import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, formatProfile } from '../db.js';
import { requireAuth, requireOwnedProfile } from '../auth.js';
import { safeDeleteUpload, saveValidatedDataUrl } from '../security.js';
import { config } from '../config.js';
import { geocodeTown } from '../services/weather.js';
import { computeWardrobeGaps, formatLearnedSummary } from '../services/stylistEngine.js';
import { seedStarterWardrobeForProfile } from '../seed.js';
import { DEFAULT_STYLE, STYLE_OPTIONS, isValidStyleTag, normalizeStyleList } from '../../../shared/styles.js';

const router = Router();
router.use(requireAuth);

const styleListSchema = z
  .array(z.string().trim().max(40))
  .max(STYLE_OPTIONS.length)
  .transform((arr) => normalizeStyleList(arr))
  .refine((arr) => arr.every(isValidStyleTag), {
    message: `Style must be one of: ${STYLE_OPTIONS.join(', ')}.`,
  });

const createSchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(60),
  wearType: z.enum(['Menswear', 'Womenswear', 'Both']).default('Both'),
  styles: styleListSchema.default([DEFAULT_STYLE]),
  town: z.string().trim().max(80).default('Bengaluru'),
  seedSample: z.boolean().optional(),
});

const patchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  wearType: z.enum(['Menswear', 'Womenswear', 'Both']).optional(),
  styles: styleListSchema.optional(),
  town: z.string().trim().max(80).optional(),
  photoConsent: z.boolean().optional(),
  onboarded: z.boolean().optional(),
  sizes: z
    .object({
      shirt: z.string().max(24).optional(),
      tshirt: z.string().max(24).optional(),
      trousers: z.string().max(24).optional(),
      shoes: z.string().max(24).optional(),
      jacket: z.string().max(24).optional(),
      fitNotes: z.string().max(200).optional(),
    })
    .optional(),
  day: z
    .object({
      area: z.string().max(80).optional(),
      morningAlertTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      morningAlertEnabled: z.boolean().optional(),
    })
    .optional(),
  shopping: z
    .object({
      favShops: z.string().max(200).optional(),
      budgetShirt: z.union([z.number().nonnegative(), z.literal(''), z.null()]).optional(),
      budgetTrousers: z.union([z.number().nonnegative(), z.literal(''), z.null()]).optional(),
      budgetShoes: z.union([z.number().nonnegative(), z.literal(''), z.null()]).optional(),
      budgetJacket: z.union([z.number().nonnegative(), z.literal(''), z.null()]).optional(),
      currency: z.enum(['INR', 'GBP', 'USD', 'EUR']).optional(),
    })
    .optional(),
});

function hydrateProfile(row, db) {
  const base = formatProfile(row);
  const pieceCount = db.prepare('SELECT COUNT(*) AS cnt FROM garments WHERE profile_id = ?').get(row.id).cnt;
  const memories = db
    .prepare('SELECT id, note, source, created_at FROM memories WHERE profile_id = ? ORDER BY created_at DESC')
    .all(row.id);
  const garmentRows = db
    .prepare('SELECT category, sub_category AS subCategory, formality, style_tags_json, rain_safe AS rainSafe FROM garments WHERE profile_id = ?')
    .all(row.id)
    .map((g) => ({
      ...g,
      styleTags: (() => {
        try {
          return g.style_tags_json ? JSON.parse(g.style_tags_json) : [];
        } catch {
          return [];
        }
      })(),
    }));
  const gaps = computeWardrobeGaps(garmentRows, base.shopping, base);
  return {
    ...base,
    pieceCount,
    memories,
    learnedSummary: formatLearnedSummary(base.learned),
    wardrobeGaps: gaps,
  };
}

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM profiles WHERE user_id = ? ORDER BY created_at ASC')
    .all(req.user.id);
  return res.json({ profiles: rows.map((r) => hydrateProfile(r, db)) });
});

router.post('/', async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
  }
  const db = getDb();
  const now = new Date().toISOString();
  const id = `prf_${crypto.randomUUID().slice(0, 14)}`;
  const geo = parsed.data.town ? await geocodeTown(parsed.data.town) : null;

  db.prepare(
    `INSERT INTO profiles (
      id, user_id, name, wear_type, styles_json, town, latitude, longitude,
      avatar_variant, onboarded, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    id,
    req.user.id,
    parsed.data.name,
    parsed.data.wearType,
    JSON.stringify(parsed.data.styles),
    parsed.data.town || 'Bengaluru',
    geo?.latitude ?? null,
    geo?.longitude ?? null,
    Math.random() > 0.5 ? 'arjun' : 'meera',
    now,
    now
  );

  if (parsed.data.seedSample) {
    seedStarterWardrobeForProfile(id, db);
  }

  const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(id);
  return res.status(201).json({ profile: hydrateProfile(row, db) });
});

router.get('/:id', requireOwnedProfile, (req, res) => {
  return res.json({ profile: hydrateProfile(req.profileRow, getDb()) });
});

router.patch('/:id', requireOwnedProfile, async (req, res) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update fields.' });
  }
  const d = parsed.data;
  const r = req.profileRow;
  const town = d.day?.area ?? d.town ?? r.town;

  let lat = r.latitude;
  let lon = r.longitude;
  if (town && town.toLowerCase() !== String(r.town || '').toLowerCase()) {
    const geo = await geocodeTown(town);
    lat = geo?.latitude ?? null;
    lon = geo?.longitude ?? null;
  }

  const numOrNull = (val, fallback) => {
    if (val === undefined) return fallback;
    if (val === '' || val === null) return null;
    return Number(val);
  };

  const now = new Date().toISOString();
  const db = getDb();
  db.prepare(
    `UPDATE profiles SET
      name = ?, wear_type = ?, styles_json = ?, town = ?, latitude = ?, longitude = ?,
      photo_consent = ?, onboarded = ?,
      size_shirt = ?, size_tshirt = ?, size_trousers = ?, size_shoes = ?, size_jacket = ?, fit_notes = ?,
      morning_alert_time = ?, morning_alert_enabled = ?,
      fav_shops = ?, budget_shirt = ?, budget_trousers = ?, budget_shoes = ?, budget_jacket = ?, currency = ?,
      updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    d.name ?? r.name,
    d.wearType ?? r.wear_type,
    d.styles ? JSON.stringify(d.styles) : r.styles_json,
    town,
    lat,
    lon,
    d.photoConsent !== undefined ? (d.photoConsent ? 1 : 0) : r.photo_consent,
    d.onboarded !== undefined ? (d.onboarded ? 1 : 0) : r.onboarded,
    d.sizes?.shirt ?? r.size_shirt,
    d.sizes?.tshirt ?? r.size_tshirt,
    d.sizes?.trousers ?? r.size_trousers,
    d.sizes?.shoes ?? r.size_shoes,
    d.sizes?.jacket ?? r.size_jacket,
    d.sizes?.fitNotes ?? r.fit_notes,
    d.day?.morningAlertTime ?? r.morning_alert_time,
    d.day?.morningAlertEnabled !== undefined ? (d.day.morningAlertEnabled ? 1 : 0) : r.morning_alert_enabled,
    d.shopping?.favShops ?? r.fav_shops,
    numOrNull(d.shopping?.budgetShirt, r.budget_shirt),
    numOrNull(d.shopping?.budgetTrousers, r.budget_trousers),
    numOrNull(d.shopping?.budgetShoes, r.budget_shoes),
    numOrNull(d.shopping?.budgetJacket, r.budget_jacket),
    d.shopping?.currency ?? r.currency,
    now,
    r.id,
    req.user.id
  );

  const updated = db.prepare('SELECT * FROM profiles WHERE id = ?').get(r.id);
  return res.json({ profile: hydrateProfile(updated, db) });
});

router.post('/:id/photo', requireOwnedProfile, (req, res) => {
  const { dataUrl, consent } = req.body || {};
  if (!dataUrl) {
    return res.status(400).json({ error: 'Please select or capture a photo first.' });
  }
  try {
    const saved = saveValidatedDataUrl(dataUrl, config.uploadsDir, config.maxUploadBytes);
    if (req.profileRow.photo_path?.startsWith('/uploads/')) {
      safeDeleteUpload(req.profileRow.photo_path, config.uploadsDir);
    }
    const db = getDb();
    db.prepare('UPDATE profiles SET photo_path = ?, photo_consent = ?, updated_at = ? WHERE id = ?').run(
      saved.publicUrl,
      consent === false ? 0 : 1,
      new Date().toISOString(),
      req.profileRow.id
    );
    const updated = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.profileRow.id);
    return res.json({ profile: hydrateProfile(updated, db) });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not save photo.' });
  }
});

router.delete('/:id/photo', requireOwnedProfile, (req, res) => {
  if (req.profileRow.photo_path?.startsWith('/uploads/')) {
    safeDeleteUpload(req.profileRow.photo_path, config.uploadsDir);
  }
  const db = getDb();
  db.prepare('UPDATE profiles SET photo_path = NULL, updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    req.profileRow.id
  );
  const updated = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.profileRow.id);
  return res.json({ profile: hydrateProfile(updated, db) });
});

router.post('/:id/memory', requireOwnedProfile, (req, res) => {
  const schema = z.object({ note: z.string().trim().min(2, 'Write a short note to remember.').max(200) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid note.' });
  }
  const db = getDb();
  const memId = `mem_${crypto.randomUUID().slice(0, 12)}`;
  db.prepare('INSERT INTO memories (id, profile_id, note, source, created_at) VALUES (?, ?, ?, ?, ?)').run(
    memId,
    req.profileRow.id,
    parsed.data.note,
    'manual',
    new Date().toISOString()
  );
  const updated = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.profileRow.id);
  return res.status(201).json({ profile: hydrateProfile(updated, db) });
});

router.delete('/:id/memory/:memId', requireOwnedProfile, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM memories WHERE id = ? AND profile_id = ?').run(req.params.memId, req.profileRow.id);
  const updated = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.profileRow.id);
  return res.json({ profile: hydrateProfile(updated, db) });
});

router.post('/:id/memory/reset', requireOwnedProfile, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE profiles SET learned_likes_json = ?, learned_dislikes_json = ?, updated_at = ? WHERE id = ?').run(
    '{}',
    '{}',
    new Date().toISOString(),
    req.profileRow.id
  );
  const updated = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.profileRow.id);
  return res.json({ profile: hydrateProfile(updated, db) });
});

router.delete('/:id', requireOwnedProfile, (req, res) => {
  const db = getDb();
  const garments = db.prepare('SELECT image_path FROM garments WHERE profile_id = ?').all(req.profileRow.id);
  for (const g of garments) {
    safeDeleteUpload(g.image_path, config.uploadsDir);
  }
  safeDeleteUpload(req.profileRow.photo_path, config.uploadsDir);
  db.prepare('DELETE FROM profiles WHERE id = ? AND user_id = ?').run(req.profileRow.id, req.user.id);
  return res.json({ ok: true });
});

export default router;
