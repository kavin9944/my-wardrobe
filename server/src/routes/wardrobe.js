import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, formatGarment } from '../db.js';
import { requireAuth, requireOwnedProfile } from '../auth.js';
import { createRateLimiter, detectImageType, safeDeleteUpload, saveValidatedDataUrl } from '../security.js';
import { decryptSecret } from '../crypto.js';
import { config } from '../config.js';
import { fetchGarmentFromUrl } from '../services/imageMeta.js';
import { analyzeGarmentPhotoWithGemini } from '../services/aiProviders.js';
import { deleteFromCloudinary, isCloudinaryConfigured, uploadDataUrlToCloudinary } from '../services/cloudinary.js';
import {
  DEFAULT_STYLE,
  FABRIC_OPTIONS,
  STYLE_OPTIONS,
  getDefaultStyleAndFormality,
  inferGarmentMetadata,
  isValidFabric,
  isValidStyleTag,
  matchesGarmentSearch,
  normalizeFabric,
  normalizeStyleList,
  normalizeStyleTag,
} from '../../../shared/styles.js';

const router = Router();
router.use(requireAuth);

const analyzeLimiter = createRateLimiter({ windowMs: 60_000, max: 25 });

const CATEGORIES = ['top', 'tshirt', 'outer', 'bottom', 'shoes', 'traditional', 'accessory'];

const styleTagsSchema = z
  .array(z.string().trim().max(40))
  .max(STYLE_OPTIONS.length)
  .transform((arr) => normalizeStyleList(arr))
  .refine((arr) => arr.every(isValidStyleTag), {
    message: `Style tags must be from: ${STYLE_OPTIONS.join(', ')}.`,
  });

const fabricSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    return normalizeFabric(val);
  })
  .refine((val) => val === undefined || isValidFabric(val), {
    message: `Fabric must be one of: ${FABRIC_OPTIONS.join(', ')}.`,
  });

const garmentCreateSchema = z.object({
  name: z.string().trim().min(1, 'Give this piece a short name.').max(80),
  category: z.enum(CATEGORIES).default('top'),
  subCategory: z.string().trim().max(40).default(''),
  color: z.string().trim().min(1).max(30).default('navy'),
  secondaryColor: z.string().trim().max(30).default(''),
  brand: z.string().trim().max(50).default(''),
  styleTags: styleTagsSchema.optional(),
  seasons: z.array(z.string().trim().max(30)).max(5).default(['All season']),
  formality: z.number().int().min(1).max(4).optional(),
  warmth: z.number().int().min(1).max(3).default(2),
  rainSafe: z.boolean().default(false),
  fabric: fabricSchema,
  noIron: z.boolean().optional(),
  no_iron: z.boolean().optional(),
  status: z.enum(['clean', 'laundry']).default('clean'),
  notes: z.string().trim().max(240).default(''),
  imageDataUrl: z.string().optional(),
  imagePath: z.string().optional(),
});

const garmentPatchSchema = garmentCreateSchema.partial();

router.get('/:id/garments', requireOwnedProfile, (req, res) => {
  const db = getDb();
  const { q, category, color, status, style, fabric, noIron } = req.query;
  const rows = db
    .prepare('SELECT * FROM garments WHERE profile_id = ? ORDER BY created_at DESC')
    .all(req.profileRow.id);
  let items = rows.map(formatGarment);

  if (category && category !== 'all') {
    items = items.filter((g) => g.category === category);
  }
  if (color && color !== 'all') {
    items = items.filter((g) => g.color.toLowerCase() === String(color).toLowerCase());
  }
  if (status && status !== 'all') {
    items = items.filter((g) => g.status === status);
  }
  if (fabric && fabric !== 'all') {
    const targetFabric = normalizeFabric(String(fabric))?.toLowerCase() || '';
    items = items.filter((g) => {
      const gf = (g.fabric || '').toLowerCase();
      if (targetFabric === 'jean' || targetFabric === 'denim') {
        return gf === 'jean' || gf === 'denim';
      }
      return gf === targetFabric;
    });
  }
  if (noIron === 'true' || noIron === '1') {
    items = items.filter((g) => g.noIron === true);
  }
  if (style && style !== 'all') {
    const targetStyle = normalizeStyleTag(String(style)).toLowerCase();
    items = items.filter((g) =>
      g.styleTags.some((t) => normalizeStyleTag(t).toLowerCase() === targetStyle)
    );
  }
  if (q && String(q).trim()) {
    items = items.filter((g) => matchesGarmentSearch(g, q));
  }

  return res.json({ garments: items, total: rows.length });
});

router.post('/:id/garments', requireOwnedProfile, async (req, res) => {
  const parsed = garmentCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid garment details.' });
  }
  const d = parsed.data;
  let storedImage = null;
  let imagePublicId = null;
  if (d.imageDataUrl) {
    try {
      if (isCloudinaryConfigured()) {
        const uploaded = await uploadDataUrlToCloudinary(d.imageDataUrl, {
          folder: `my-wardrobe/${req.profileRow.id}`,
        });
        storedImage = uploaded.secureUrl;
        imagePublicId = uploaded.publicId;
      } else {
        storedImage = saveValidatedDataUrl(d.imageDataUrl, config.uploadsDir, config.maxUploadBytes).publicUrl;
      }
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  } else if (
    d.imagePath &&
    (d.imagePath.startsWith('/uploads/') || d.imagePath.startsWith('/images/') || d.imagePath.startsWith('https://res.cloudinary.com/'))
  ) {
    storedImage = d.imagePath;
  }

  const db = getDb();
  const id = `gar_${crypto.randomUUID().slice(0, 14)}`;
  const now = new Date().toISOString();

  const inferred = inferGarmentMetadata(`${d.name} ${d.subCategory}`, d.styleTags || [DEFAULT_STYLE]);
  const finalFabric = d.fabric !== undefined ? d.fabric : d.category === 'shoes' ? null : 'Cotton';
  const simpleRule = getDefaultStyleAndFormality(
    d.category,
    d.category === 'shoes'
      ? (d.formality !== undefined && d.formality <= 1 ? 'Casual' : 'Formal')
      : finalFabric
  );
  const finalStyleTags = d.styleTags && d.styleTags.length > 0 ? d.styleTags : simpleRule.styleTags;
  const finalFormality = d.formality ?? (inferred.isFormal ? Math.max(inferred.formality, simpleRule.formality) : simpleRule.formality);
  const finalNoIron = d.noIron !== undefined ? d.noIron : d.no_iron !== undefined ? d.no_iron : inferred.noIron;

  db.prepare(
    `INSERT INTO garments (
      id, profile_id, name, category, sub_category, color, secondary_color, brand,
      style_tags_json, seasons_json, formality, warmth, rain_safe, fabric, no_iron, status,
      image_path, image_public_id, wear_count, notes, source_url, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '', ?)`
  ).run(
    id,
    req.profileRow.id,
    d.name,
    d.category,
    d.subCategory,
    d.color.toLowerCase(),
    d.secondaryColor.toLowerCase(),
    d.brand,
    JSON.stringify(finalStyleTags),
    JSON.stringify(d.seasons),
    finalFormality,
    d.warmth,
    d.rainSafe ? 1 : 0,
    finalFabric ?? null,
    finalNoIron ? 1 : 0,
    d.status,
    storedImage,
    imagePublicId,
    d.notes,
    now
  );

  const created = db.prepare('SELECT * FROM garments WHERE id = ?').get(id);
  return res.status(201).json({ garment: formatGarment(created) });
});

router.post('/:id/garments/analyze-photo', requireOwnedProfile, analyzeLimiter, async (req, res) => {
  const schema = z.object({
    imageDataUrl: z.string().optional(),
    garmentId: z.string().trim().max(64).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Provide an imageDataUrl or garmentId.' });
  }

  let buffer = null;
  let detected = null;

  if (parsed.data.imageDataUrl) {
    const match = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(
      String(parsed.data.imageDataUrl)
    );
    if (!match) {
      return res.status(400).json({ error: 'Image must be a valid PNG, JPEG, WebP, or GIF file.' });
    }
    buffer = Buffer.from(match[1], 'base64');
    if (buffer.length > config.maxUploadBytes) {
      return res.status(400).json({ error: 'Image exceeds the 8 MB upload limit.' });
    }
    detected = detectImageType(buffer);
    if (!detected) {
      return res.status(400).json({ error: 'File contents do not match a valid image format.' });
    }
  } else if (parsed.data.garmentId) {
    const db = getDb();
    const row = db
      .prepare('SELECT image_path FROM garments WHERE id = ? AND profile_id = ?')
      .get(parsed.data.garmentId, req.profileRow.id);
    if (!row?.image_path) {
      return res.status(404).json({ error: 'No stored photo found for this piece.' });
    }
    let fullPath = null;
    if (row.image_path.startsWith('/uploads/')) {
      const candidate = path.resolve(config.uploadsDir, path.basename(row.image_path));
      if (candidate.startsWith(path.resolve(config.uploadsDir))) fullPath = candidate;
    } else if (row.image_path.startsWith('/images/')) {
      const imagesRoot = path.resolve(config.webDistDir, 'images');
      const fallbackRoot = path.resolve(config.rootDir, 'web/public/images');
      const base = path.basename(row.image_path);
      const distCandidate = path.resolve(imagesRoot, base);
      const pubCandidate = path.resolve(fallbackRoot, base);
      if (distCandidate.startsWith(imagesRoot) && fs.existsSync(distCandidate)) fullPath = distCandidate;
      else if (pubCandidate.startsWith(fallbackRoot) && fs.existsSync(pubCandidate)) fullPath = pubCandidate;
    }
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Stored photo file could not be read.' });
    }
    buffer = fs.readFileSync(fullPath);
    detected = detectImageType(buffer);
    if (!detected) {
      return res.status(400).json({ error: 'Stored photo is not a supported image format.' });
    }
  } else {
    return res.status(400).json({ error: 'Provide an imageDataUrl or garmentId.' });
  }

  const db = getDb();
  const conn = db
    .prepare('SELECT api_key_enc, model FROM ai_connections WHERE profile_id = ? AND provider = ? AND status = ?')
    .get(req.profileRow.id, 'gemini', 'connected');

  if (!conn) {
    return res.json({
      aiUsed: false,
      reason: 'not_connected',
      message: 'Connect Gemini in You → Your AI for automatic colour detection.',
    });
  }

  const apiKey = decryptSecret(conn.api_key_enc);
  if (!apiKey) {
    return res.json({
      aiUsed: false,
      reason: 'key_error',
      error: 'Stored Gemini key could not be unlocked. Try reconnecting in You → Your AI.',
    });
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
      provider: 'gemini',
      model: result.model,
      error: result.error,
    });
  }

  return res.json({
    aiUsed: true,
    provider: 'gemini',
    model: result.model,
    detection: result.detection,
  });
});

router.post('/:id/garments/from-url', requireOwnedProfile, async (req, res) => {
  const schema = z.object({ url: z.string().trim().url('Paste a valid https:// link.') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid link.' });
  }
  try {
    const imported = await fetchGarmentFromUrl(parsed.data.url);
    const meta = inferGarmentMetadata(imported.title, [DEFAULT_STYLE]);

    const db = getDb();
    const id = `gar_${crypto.randomUUID().slice(0, 14)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO garments (
        id, profile_id, name, category, sub_category, color, style_tags_json, seasons_json,
        formality, warmth, rain_safe, fabric, no_iron, status, image_path, wear_count, notes, source_url, created_at
      ) VALUES (?, ?, ?, ?, '', 'navy', ?, '["All season"]', ?, 2, 0, ?, ?, 'clean', ?, 0, 'Imported from link.', ?, ?)`
    ).run(
      id,
      req.profileRow.id,
      imported.title,
      meta.category,
      JSON.stringify(meta.styleTags),
      meta.formality,
      meta.fabric ?? null,
      meta.noIron ? 1 : 0,
      imported.publicUrl,
      imported.sourceUrl,
      now
    );

    const created = db.prepare('SELECT * FROM garments WHERE id = ?').get(id);
    return res.status(201).json({ garment: formatGarment(created) });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not import from that link.' });
  }
});

router.patch('/:id/garments/:gid', requireOwnedProfile, async (req, res) => {
  const parsed = garmentPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid garment update.' });
  }
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM garments WHERE id = ? AND profile_id = ?')
    .get(req.params.gid, req.profileRow.id);
  if (!row) return res.status(404).json({ error: 'Piece not found in your closet.' });

  const d = parsed.data;
  let nextImagePath = row.image_path;
  let nextImagePublicId = row.image_public_id || null;
  let newUploadedPath = null;
  let replacedOldCloudinaryId = null;
  if (d.imageDataUrl) {
    try {
      if (isCloudinaryConfigured()) {
        const uploaded = await uploadDataUrlToCloudinary(d.imageDataUrl, {
          folder: `my-wardrobe/${req.profileRow.id}`,
        });
        nextImagePath = uploaded.secureUrl;
        nextImagePublicId = uploaded.publicId;
        newUploadedPath = uploaded.secureUrl;
        if (row.image_public_id && row.image_public_id !== uploaded.publicId) {
          replacedOldCloudinaryId = row.image_public_id;
        }
      } else {
        newUploadedPath = saveValidatedDataUrl(d.imageDataUrl, config.uploadsDir, config.maxUploadBytes).publicUrl;
        nextImagePath = newUploadedPath;
        nextImagePublicId = null;
      }
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  } else if (
    d.imagePath &&
    (d.imagePath.startsWith('/uploads/') || d.imagePath.startsWith('/images/') || d.imagePath.startsWith('https://res.cloudinary.com/'))
  ) {
    nextImagePath = d.imagePath;
  }

  const nextCategory = d.category ?? row.category;
  const nextFabric = d.fabric !== undefined ? d.fabric : row.fabric;
  const simpleRule = getDefaultStyleAndFormality(nextCategory, nextFabric);
  const nextStyleTags = d.styleTags
    ? JSON.stringify(d.styleTags)
    : d.category !== undefined || d.fabric !== undefined
      ? JSON.stringify(simpleRule.styleTags)
      : row.style_tags_json;
  const nextFormality =
    d.formality !== undefined
      ? d.formality
      : d.category !== undefined || d.fabric !== undefined
        ? simpleRule.formality
        : row.formality;
  const nextNoIron =
    d.noIron !== undefined ? (d.noIron ? 1 : 0) : d.no_iron !== undefined ? (d.no_iron ? 1 : 0) : row.no_iron;

  db.prepare(
    `UPDATE garments SET
      name = ?, category = ?, sub_category = ?, color = ?, secondary_color = ?, brand = ?,
      style_tags_json = ?, seasons_json = ?, formality = ?, warmth = ?, rain_safe = ?,
      fabric = ?, no_iron = ?, status = ?, notes = ?, image_path = ?, image_public_id = ?
     WHERE id = ? AND profile_id = ?`
  ).run(
    d.name ?? row.name,
    nextCategory,
    d.subCategory ?? row.sub_category,
    d.color ? d.color.toLowerCase() : row.color,
    d.secondaryColor !== undefined ? d.secondaryColor.toLowerCase() : row.secondary_color,
    d.brand ?? row.brand,
    nextStyleTags,
    d.seasons ? JSON.stringify(d.seasons) : row.seasons_json,
    nextFormality,
    d.warmth ?? row.warmth,
    d.rainSafe !== undefined ? (d.rainSafe ? 1 : 0) : row.rain_safe,
    nextFabric ?? null,
    nextNoIron,
    d.status ?? row.status,
    d.notes ?? row.notes,
    nextImagePath,
    nextImagePublicId,
    row.id,
    req.profileRow.id
  );
  if (newUploadedPath && row.image_path && row.image_path !== newUploadedPath && row.image_path.startsWith('/uploads/')) {
    safeDeleteUpload(row.image_path, config.uploadsDir);
  }
  if (replacedOldCloudinaryId) {
    await deleteFromCloudinary(replacedOldCloudinaryId);
  }
  const updated = db.prepare('SELECT * FROM garments WHERE id = ?').get(row.id);
  return res.json({ garment: formatGarment(updated) });
});

router.delete('/:id/garments/:gid', requireOwnedProfile, async (req, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM garments WHERE id = ? AND profile_id = ?')
    .get(req.params.gid, req.profileRow.id);
  if (!row) return res.status(404).json({ error: 'Piece not found.' });
  if (row.image_public_id) {
    await deleteFromCloudinary(row.image_public_id);
  }
  if (row.image_path && row.image_path.startsWith('/uploads/')) {
    safeDeleteUpload(row.image_path, config.uploadsDir);
  }
  db.prepare('DELETE FROM garments WHERE id = ? AND profile_id = ?').run(row.id, req.profileRow.id);
  return res.json({ ok: true });
});

export default router;
