import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, formatGarment, safeJsonParse } from '../db.js';
import { requireAuth } from '../auth.js';
import { hashToken, randomToken, decryptSecret } from '../crypto.js';
import { config } from '../config.js';
import { createRateLimiter, detectImageType, saveValidatedDataUrl } from '../security.js';
import { buildCaptureSessionUrls } from '../network.js';
import { analyzeGarmentPhotoWithGemini } from '../services/aiProviders.js';
import { isCloudinaryConfigured, uploadDataUrlToCloudinary } from '../services/cloudinary.js';
import {
  DEFAULT_STYLE,
  FABRIC_OPTIONS,
  getDefaultStyleAndFormality,
  inferGarmentMetadata,
  isValidFabric,
  normalizeColorName,
  normalizeFabric,
} from '../../../shared/styles.js';

const CAPTURE_TTL_MS = 20 * 60 * 1000; // 20 minutes
const CATEGORIES = ['top', 'tshirt', 'outer', 'bottom', 'shoes', 'traditional', 'accessory'];

// In-memory SSE subscriber registry keyed by capture_sessions.id
const sseSubscribers = new Map();

function writeSse(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // ignore broken pipe; close handler cleans up
  }
}

export function emitCaptureEvent(sessionId, event, data) {
  const subs = sseSubscribers.get(sessionId);
  if (!subs || subs.size === 0) return;
  for (const res of subs) {
    writeSse(res, event, data);
  }
}

function closeCaptureStreams(sessionId) {
  const subs = sseSubscribers.get(sessionId);
  if (!subs) return;
  for (const res of subs) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  sseSubscribers.delete(sessionId);
}

function expireIfStale(row, db) {
  if (!row) return null;
  if (row.status === 'active' && new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('UPDATE capture_sessions SET status = ? WHERE id = ?').run('expired', row.id);
    emitCaptureEvent(row.id, 'session_closed', { reason: 'expired', sessionId: row.id });
    closeCaptureStreams(row.id);
    return { ...row, status: 'expired' };
  }
  return row;
}

function lookupCaptureSessionByToken(rawToken, db) {
  const token = String(rawToken || '').trim();
  if (token.length < 16 || token.length > 160) {
    return { ok: false, status: 401, error: 'Invalid camera session link.' };
  }
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT cs.*, p.name AS profile_name, p.styles_json AS profile_styles_json
       FROM capture_sessions cs
       JOIN profiles p ON p.id = cs.profile_id
       WHERE cs.token_hash = ?`
    )
    .get(tokenHash);
  if (!row) {
    return { ok: false, status: 401, error: 'Camera session link not found.' };
  }
  const fresh = expireIfStale(row, db);
  if (fresh.status === 'revoked') {
    return { ok: false, status: 403, error: 'This camera session has been disconnected.' };
  }
  if (fresh.status === 'expired') {
    return { ok: false, status: 403, error: 'This camera session expired. Scan a new QR code on your computer.' };
  }
  return { ok: true, row: fresh };
}

function revokeSessionRow(sessionId, reason, db) {
  const row = db.prepare('SELECT status FROM capture_sessions WHERE id = ?').get(sessionId);
  if (!row) return false;
  if (row.status === 'active') {
    db.prepare('UPDATE capture_sessions SET status = ? WHERE id = ?').run('revoked', sessionId);
  }
  emitCaptureEvent(sessionId, 'session_closed', { reason, sessionId });
  closeCaptureStreams(sessionId);
  return true;
}

const publicCaptureLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });
const publicUploadLimiter = createRateLimiter({ windowMs: 60_000, max: 25 });
const publicAnalyzeLimiter = createRateLimiter({ windowMs: 60_000, max: 25 });

// ---------------------------------------------------------------------------
// Authenticated desktop session endpoints (/api/capture-sessions)
// ---------------------------------------------------------------------------
export const captureSessionRoutes = Router();
captureSessionRoutes.use(requireAuth);

captureSessionRoutes.post('/', (req, res) => {
  const schema = z.object({ profileId: z.string().trim().min(1).max(80) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'profileId is required.' });
  }

  const db = getDb();
  const profileRow = db
    .prepare('SELECT id, name FROM profiles WHERE id = ? AND user_id = ?')
    .get(parsed.data.profileId, req.user.id);
  if (!profileRow) {
    return res.status(404).json({ error: 'Profile not found.' });
  }

  const sessionId = `cap_${crypto.randomUUID().slice(0, 14)}`;
  const token = randomToken(32); // 32 opaque random bytes, stored hashed only
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + CAPTURE_TTL_MS);

  db.prepare(
    `INSERT INTO capture_sessions (
      id, token_hash, user_id, profile_id, status, connected_at, created_at, expires_at, photo_count
    ) VALUES (?, ?, ?, ?, 'active', NULL, ?, ?, 0)`
  ).run(sessionId, tokenHash, req.user.id, profileRow.id, now.toISOString(), expires.toISOString());

  const { lanUrls, recommendedUrl } = buildCaptureSessionUrls(req, token);
  return res.status(201).json({
    sessionId,
    token,
    profileName: profileRow.name,
    expiresAt: expires.toISOString(),
    lanUrls,
    recommendedUrl,
  });
});

captureSessionRoutes.get('/:sessionId/events', (req, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM capture_sessions WHERE id = ? AND user_id = ?')
    .get(req.params.sessionId, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Capture session not found.' });
  }

  const fresh = expireIfStale(row, db);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  writeSse(res, 'ready', {
    sessionId: fresh.id,
    status: fresh.status,
    connectedAt: fresh.connected_at,
    photoCount: fresh.photo_count,
    expiresAt: fresh.expires_at,
  });

  if (fresh.status !== 'active') {
    writeSse(res, 'session_closed', { reason: fresh.status, sessionId: fresh.id });
    return res.end();
  }

  if (!sseSubscribers.has(fresh.id)) sseSubscribers.set(fresh.id, new Set());
  sseSubscribers.get(fresh.id).add(res);

  const heartbeat = setInterval(() => {
    try {
      const current = db.prepare('SELECT status, expires_at FROM capture_sessions WHERE id = ?').get(fresh.id);
      if (!current || current.status !== 'active') {
        writeSse(res, 'session_closed', { reason: current?.status || 'revoked', sessionId: fresh.id });
        clearInterval(heartbeat);
        res.end();
        return;
      }
      if (new Date(current.expires_at).getTime() <= Date.now()) {
        expireIfStale({ ...current, id: fresh.id }, db);
        clearInterval(heartbeat);
        return;
      }
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 20_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    const subs = sseSubscribers.get(fresh.id);
    if (subs) {
      subs.delete(res);
      if (subs.size === 0) sseSubscribers.delete(fresh.id);
    }
  });
});

captureSessionRoutes.delete('/:sessionId', (req, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT id FROM capture_sessions WHERE id = ? AND user_id = ?')
    .get(req.params.sessionId, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Capture session not found.' });
  }
  revokeSessionRow(row.id, 'revoked_by_desktop', db);
  return res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Public token-scoped mobile upload endpoints (/api/capture/:token/...)
// Strictly upload-only — never exposes settings, other garments, AI keys, or cookies
// ---------------------------------------------------------------------------
export const capturePublicRoutes = Router();

capturePublicRoutes.get('/:token/status', publicCaptureLimiter, (req, res) => {
  const db = getDb();
  const check = lookupCaptureSessionByToken(req.params.token, db);
  if (!check.ok) {
    return res.status(check.status).json({ error: check.error });
  }
  const row = check.row;
  const nowIso = new Date().toISOString();
  if (!row.connected_at) {
    db.prepare('UPDATE capture_sessions SET connected_at = ? WHERE id = ?').run(nowIso, row.id);
    row.connected_at = nowIso;
    emitCaptureEvent(row.id, 'phone_connected', {
      sessionId: row.id,
      connectedAt: nowIso,
      photoCount: row.photo_count,
    });
  } else {
    emitCaptureEvent(row.id, 'phone_connected', {
      sessionId: row.id,
      connectedAt: row.connected_at,
      photoCount: row.photo_count,
    });
  }

  const hasGemini = Boolean(
    db
      .prepare('SELECT 1 FROM ai_connections WHERE profile_id = ? AND provider = ? AND status = ?')
      .get(row.profile_id, 'gemini', 'connected')
  );

  return res.json({
    profileName: row.profile_name,
    expiresAt: row.expires_at,
    photoCount: row.photo_count,
    geminiConnected: hasGemini,
  });
});

capturePublicRoutes.post('/:token/analyze', publicAnalyzeLimiter, async (req, res) => {
  const db = getDb();
  const check = lookupCaptureSessionByToken(req.params.token, db);
  if (!check.ok) {
    return res.status(check.status).json({ error: check.error });
  }

  const imageDataUrl = String(req.body?.imageDataUrl || '');
  const match = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(imageDataUrl);
  if (!match) {
    return res.status(400).json({ error: 'Image must be a valid PNG, JPEG, WebP, or GIF file.' });
  }
  const buffer = Buffer.from(match[1], 'base64');
  if (buffer.length > config.maxUploadBytes) {
    return res.status(400).json({ error: 'Image exceeds the 8 MB upload limit.' });
  }
  const detected = detectImageType(buffer);
  if (!detected) {
    return res.status(400).json({ error: 'File contents do not match a valid image format.' });
  }

  const conn = db
    .prepare('SELECT api_key_enc, model FROM ai_connections WHERE profile_id = ? AND provider = ? AND status = ?')
    .get(check.row.profile_id, 'gemini', 'connected');
  if (!conn) {
    return res.json({ aiUsed: false, reason: 'not_connected' });
  }
  const apiKey = decryptSecret(conn.api_key_enc);
  if (!apiKey) {
    return res.json({ aiUsed: false, reason: 'key_error' });
  }

  const result = await analyzeGarmentPhotoWithGemini({
    apiKey,
    model: conn.model,
    base64Data: buffer.toString('base64'),
    mimeType: detected.mime,
  });

  if (!result.ok) {
    return res.json({
      aiUsed: false,
      reason: 'provider_error',
      model: result.model,
      error: result.error,
    });
  }
  return res.json({ aiUsed: true, provider: 'gemini', model: result.model, detection: result.detection });
});

const uploadSchema = z.object({
  imageDataUrl: z.string().min(20, 'Photo is required.'),
  name: z.string().trim().max(80).optional(),
  category: z.enum(CATEGORIES).optional(),
  color: z.string().trim().max(30).optional(),
  colour: z.string().trim().max(30).optional(),
  secondaryColor: z.string().trim().max(30).optional(),
  fabric: z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => (v === undefined ? undefined : normalizeFabric(v)))
    .refine((v) => v === undefined || isValidFabric(v), {
      message: `Fabric must be one of: ${FABRIC_OPTIONS.join(', ')}.`,
    }),
  noIron: z.boolean().optional(),
});

capturePublicRoutes.post('/:token/upload', publicUploadLimiter, async (req, res) => {
  const db = getDb();
  const check = lookupCaptureSessionByToken(req.params.token, db);
  if (!check.ok) {
    return res.status(check.status).json({ error: check.error });
  }
  const row = check.row;

  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid upload payload.' });
  }
  const d = parsed.data;

  let storedUrl = null;
  let imagePublicId = null;
  try {
    if (isCloudinaryConfigured()) {
      const uploaded = await uploadDataUrlToCloudinary(d.imageDataUrl, {
        folder: `my-wardrobe/${row.profile_id}`,
      });
      storedUrl = uploaded.secureUrl;
      imagePublicId = uploaded.publicId;
    } else {
      storedUrl = saveValidatedDataUrl(d.imageDataUrl, config.uploadsDir, config.maxUploadBytes).publicUrl;
    }
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const chosenColor = normalizeColorName(d.color || d.colour || '') || 'navy';
  const chosenSecondary = normalizeColorName(d.secondaryColor || '');
  const profileStyles = safeJsonParse(row.profile_styles_json, [DEFAULT_STYLE]).slice(0, 2);
  const baseName =
    (d.name && d.name.trim()) ||
    `${chosenColor.charAt(0).toUpperCase() + chosenColor.slice(1)} ${
      { top: 'top', outer: 'layer', bottom: 'bottom', shoes: 'shoes', traditional: 'piece', accessory: 'accessory' }[
        d.category || 'top'
      ] || 'piece'
    }`;

  const inferred = inferGarmentMetadata(baseName, profileStyles.length > 0 ? profileStyles : [DEFAULT_STYLE]);
  const finalCategory =
    d.category === 'bottom'
      ? 'bottom'
      : d.category === 'tshirt'
        ? 'tshirt'
        : d.category === 'shoes'
          ? 'shoes'
          : d.category === 'top'
            ? 'top'
            : inferred.category === 'bottom'
              ? 'bottom'
              : 'top';
  const finalFabric = d.fabric !== undefined ? d.fabric : 'Cotton';
  const simpleRule = getDefaultStyleAndFormality(finalCategory, finalFabric);
  const finalNoIron = d.noIron !== undefined ? d.noIron : inferred.noIron;

  const gid = `gar_${crypto.randomUUID().slice(0, 14)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO garments (
      id, profile_id, name, category, sub_category, color, secondary_color, brand,
      style_tags_json, seasons_json, formality, warmth, rain_safe, fabric, no_iron, status,
      image_path, image_public_id, wear_count, notes, source_url, created_at
    ) VALUES (?, ?, ?, ?, '', ?, ?, '', ?, '["All season"]', ?, 2, 0, ?, ?, 'clean', ?, ?, 0, 'Added via phone camera.', '', ?)`
  ).run(
    gid,
    row.profile_id,
    baseName,
    finalCategory,
    chosenColor,
    chosenSecondary,
    JSON.stringify(simpleRule.styleTags),
    simpleRule.formality,
    finalFabric ?? null,
    finalNoIron ? 1 : 0,
    storedUrl,
    imagePublicId,
    now
  );

  db.prepare('UPDATE capture_sessions SET photo_count = photo_count + 1, connected_at = COALESCE(connected_at, ?) WHERE id = ?').run(
    now,
    row.id
  );

  const created = formatGarment(db.prepare('SELECT * FROM garments WHERE id = ?').get(gid));
  const updatedCount = db.prepare('SELECT photo_count FROM capture_sessions WHERE id = ?').get(row.id)?.photo_count || 1;

  emitCaptureEvent(row.id, 'garment_added', {
    sessionId: row.id,
    garment: created,
    photoCount: updatedCount,
  });

  return res.status(201).json({ garment: created, photoCount: updatedCount });
});

capturePublicRoutes.post('/:token/close', publicCaptureLimiter, (req, res) => {
  const db = getDb();
  const check = lookupCaptureSessionByToken(req.params.token, db);
  if (!check.ok) {
    return res.status(check.status).json({ error: check.error });
  }
  revokeSessionRow(check.row.id, 'disconnected_by_phone', db);
  return res.json({ ok: true });
});
