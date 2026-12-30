import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getStore, formatGarment, safeJsonParse } from '../store/index.js';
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

async function expireIfStale(row) {
  if (!row) return null;
  const store = getStore();
  if (row.status === 'active' && new Date(row.expires_at).getTime() <= Date.now()) {
    await store.updateCaptureSession(row.id, { status: 'expired' });
    emitCaptureEvent(row.id, 'session_closed', { reason: 'expired', sessionId: row.id });
    closeCaptureStreams(row.id);
    return { ...row, status: 'expired' };
  }
  return row;
}

async function lookupCaptureSessionByToken(rawToken) {
  const store = getStore();
  const token = String(rawToken || '').trim();
  if (token.length < 16 || token.length > 160) {
    return { ok: false, status: 401, error: 'Invalid camera session link.' };
  }
  const tokenHash = hashToken(token);
  const row = await store.getCaptureSessionByToken(tokenHash);
  if (!row) {
    return { ok: false, status: 401, error: 'Camera session link not found.' };
  }
  const fresh = await expireIfStale(row);
  if (fresh.status === 'revoked') {
    return { ok: false, status: 403, error: 'This camera session has been disconnected.' };
  }
  if (fresh.status === 'expired') {
    return { ok: false, status: 403, error: 'This camera session expired. Scan a new QR code on your computer.' };
  }
  return { ok: true, row: fresh };
}

async function revokeSessionRow(sessionId, reason = 'revoked') {
  const store = getStore();
  await store.updateCaptureSession(sessionId, { status: 'revoked' });
  emitCaptureEvent(sessionId, 'session_closed', { reason, sessionId });
  closeCaptureStreams(sessionId);
}

// ---------------------------------------------------------------------------
// Authenticated desktop session endpoints (/api/capture-sessions)
// ---------------------------------------------------------------------------
export const captureSessionRoutes = Router();
captureSessionRoutes.use(requireAuth);

captureSessionRoutes.post('/', async (req, res) => {
  const schema = z.object({ profileId: z.string().trim().min(1).max(80) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'profileId is required.' });
  }

  const store = getStore();
  const profileRow = await store.getProfile(parsed.data.profileId, req.user.id);
  if (!profileRow) {
    return res.status(404).json({ error: 'Profile not found.' });
  }

  const sessionId = `cap_${crypto.randomUUID().slice(0, 14)}`;
  const token = randomToken(32); // 32 opaque random bytes, stored hashed only
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + CAPTURE_TTL_MS);

  await store.createCaptureSession({
    id: sessionId,
    token_hash: tokenHash,
    user_id: req.user.id,
    profile_id: profileRow.id,
    status: 'active',
    connected_at: null,
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
    photo_count: 0,
  });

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

captureSessionRoutes.get('/:sessionId/events', async (req, res) => {
  const store = getStore();
  const row = await store.getCaptureSession(req.params.sessionId, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Capture session not found.' });
  }

  const fresh = await expireIfStale(row);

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

  const heartbeat = setInterval(async () => {
    try {
      const current = await store.getCaptureSession(fresh.id, req.user.id);
      if (!current || current.status !== 'active') {
        writeSse(res, 'session_closed', { reason: current?.status || 'revoked', sessionId: fresh.id });
        clearInterval(heartbeat);
        res.end();
        return;
      }
      if (new Date(current.expires_at).getTime() <= Date.now()) {
        await expireIfStale({ ...current, id: fresh.id });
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

captureSessionRoutes.delete('/:sessionId', async (req, res) => {
  const store = getStore();
  const row = await store.getCaptureSession(req.params.sessionId, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Capture session not found.' });
  }
  await revokeSessionRow(row.id, 'revoked_by_desktop');
  return res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Public token-scoped mobile upload endpoints (/api/capture/:token/...)
// Strictly upload-only — never exposes settings, other garments, AI keys, or cookies
// ---------------------------------------------------------------------------
const publicCaptureLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });
const publicUploadLimiter = createRateLimiter({ windowMs: 60_000, max: 25 });
const publicAnalyzeLimiter = createRateLimiter({ windowMs: 60_000, max: 25 });

export const capturePublicRoutes = Router();

capturePublicRoutes.get('/:token/status', publicCaptureLimiter, async (req, res) => {
  const check = await lookupCaptureSessionByToken(req.params.token);
  if (!check.ok) {
    return res.status(check.status).json({ error: check.error });
  }
  const row = check.row;
  const nowIso = new Date().toISOString();
  const store = getStore();
  if (!row.connected_at) {
    await store.updateCaptureSession(row.id, { connected_at: nowIso });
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

  const hasGemini = Boolean(await store.getAiConnection(row.profile_id, 'gemini'));

  return res.json({
    profileName: row.profile_name,
    expiresAt: row.expires_at,
    photoCount: row.photo_count,
    geminiConnected: hasGemini,
  });
});

capturePublicRoutes.post('/:token/analyze', publicAnalyzeLimiter, async (req, res) => {
  const check = await lookupCaptureSessionByToken(req.params.token);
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

  const conn = await getStore().getAiConnection(check.row.profile_id, 'gemini');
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
  shoeStyle: z.enum(['Formal', 'Casual']).optional(),
  noIron: z.boolean().optional(),
});

capturePublicRoutes.post('/:token/upload', publicUploadLimiter, async (req, res) => {
  const check = await lookupCaptureSessionByToken(req.params.token);
  if (!check.ok) {
    return res.status(check.status).json({ error: check.error });
  }
  const row = check.row;

  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid upload payload.' });
  }
  const d = parsed.data;
  const store = getStore();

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
  const finalFabric = finalCategory === 'shoes' ? null : (d.fabric !== undefined ? d.fabric : 'Cotton');
  const simpleRule = finalCategory === 'shoes' && d.shoeStyle
    ? (d.shoeStyle === 'Casual'
      ? { styleTags: ['Casual'], formality: 2, label: 'Casual' }
      : { styleTags: ['Formal wear'], formality: 4, label: 'Formal' })
    : getDefaultStyleAndFormality(finalCategory, finalFabric);
  const finalNoIron = d.noIron !== undefined ? d.noIron : inferred.noIron;

  const gid = `gar_${crypto.randomUUID().slice(0, 14)}`;
  const now = new Date().toISOString();

  await store.createGarment({
    id: gid,
    profile_id: row.profile_id,
    name: baseName,
    category: finalCategory,
    sub_category: '',
    color: chosenColor,
    secondary_color: chosenSecondary,
    brand: '',
    style_tags_json: JSON.stringify(simpleRule.styleTags),
    seasons_json: JSON.stringify(['All season']),
    formality: simpleRule.formality,
    warmth: 2,
    rain_safe: 0,
    fabric: finalFabric ?? null,
    no_iron: finalNoIron ? 1 : 0,
    status: 'clean',
    image_path: storedUrl,
    image_public_id: imagePublicId,
    wear_count: 0,
    last_worn_at: null,
    notes: 'Added via phone camera.',
    source_url: '',
    created_at: now,
  });

  await store.updateCaptureSession(row.id, { photo_count: (row.photo_count || 0) + 1, connected_at: row.connected_at || now });

  const created = await store.getGarment(gid, row.profile_id);
  const updatedCount = (row.photo_count || 0) + 1;

  emitCaptureEvent(row.id, 'garment_added', {
    sessionId: row.id,
    garment: formatGarment(created),
    photoCount: updatedCount,
  });

  return res.status(201).json({ garment: formatGarment(created), photoCount: updatedCount });
});

capturePublicRoutes.post('/:token/close', publicCaptureLimiter, async (req, res) => {
  const check = await lookupCaptureSessionByToken(req.params.token);
  if (!check.ok) {
    return res.status(check.status).json({ error: check.error });
  }
  await revokeSessionRow(check.row.id, 'disconnected_by_phone');
  return res.json({ ok: true });
});
