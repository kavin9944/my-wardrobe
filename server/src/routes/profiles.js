import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getStore, formatProfile, safeJsonParse } from '../store/index.js';
import { requireAuth, requireOwnedProfile } from '../auth.js';
import { safeDeleteUpload, saveValidatedDataUrl } from '../security.js';
import { config } from '../config.js';
import { geocodeTown } from '../services/weather.js';
import { computeWardrobeGaps, formatLearnedSummary } from '../services/stylistEngine.js';
import { seedStarterWardrobeForProfile } from '../seed.js';
import { deleteFromCloudinary, isCloudinaryConfigured, uploadDataUrlToCloudinary } from '../services/cloudinary.js';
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

async function hydrateProfile(row) {
  if (!row) return null;
  const store = getStore();
  const base = formatProfile(row);
  const pieceCount = await store.countGarments(row.id);
  const memories = await store.getMemories(row.id);
  const garmentRows = await store.getGarmentRowsForGaps(row.id);
  const gaps = computeWardrobeGaps(garmentRows, base.shopping, base);
  return {
    ...base,
    pieceCount,
    memories,
    learnedSummary: formatLearnedSummary(base.learned),
    wardrobeGaps: gaps,
  };
}

router.get('/', async (req, res) => {
  const rows = await getStore().getProfiles(req.user.id);
  return res.json({ profiles: await Promise.all(rows.map((r) => hydrateProfile(r))) });
});

router.post('/', async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
  }
  const store = getStore();
  const now = new Date().toISOString();
  const id = `prf_${crypto.randomUUID().slice(0, 14)}`;
  const geo = parsed.data.town ? await geocodeTown(parsed.data.town) : null;

  await store.createProfile({
    id,
    user_id: req.user.id,
    name: parsed.data.name,
    wear_type: parsed.data.wearType,
    styles_json: JSON.stringify(parsed.data.styles),
    town: parsed.data.town || 'Bengaluru',
    latitude: geo?.latitude ?? null,
    longitude: geo?.longitude ?? null,
    avatar_variant: Math.random() > 0.5 ? 'arjun' : 'meera',
    onboarded: 0,
    created_at: now,
    updated_at: now,
  });

  if (parsed.data.seedSample) {
    await seedStarterWardrobeForProfile(id, store);
  }

  const row = await store.getProfileById(id);
  return res.status(201).json({ profile: await hydrateProfile(row) });
});

router.get('/:id', requireOwnedProfile, async (req, res) => {
  return res.json({ profile: await hydrateProfile(req.profileRow) });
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
  const store = getStore();
  await store.updateProfile(r.id, req.user.id, {
    name: d.name ?? r.name,
    wear_type: d.wearType ?? r.wear_type,
    styles_json: d.styles ? JSON.stringify(d.styles) : r.styles_json,
    town,
    latitude: lat,
    longitude: lon,
    photo_consent: d.photoConsent !== undefined ? (d.photoConsent ? 1 : 0) : r.photo_consent,
    onboarded: d.onboarded !== undefined ? (d.onboarded ? 1 : 0) : r.onboarded,
    size_shirt: d.sizes?.shirt ?? r.size_shirt,
    size_tshirt: d.sizes?.tshirt ?? r.size_tshirt,
    size_trousers: d.sizes?.trousers ?? r.size_trousers,
    size_shoes: d.sizes?.shoes ?? r.size_shoes,
    size_jacket: d.sizes?.jacket ?? r.size_jacket,
    fit_notes: d.sizes?.fitNotes ?? r.fit_notes,
    morning_alert_time: d.day?.morningAlertTime ?? r.morning_alert_time,
    morning_alert_enabled: d.day?.morningAlertEnabled !== undefined ? (d.day.morningAlertEnabled ? 1 : 0) : r.morning_alert_enabled,
    fav_shops: d.shopping?.favShops ?? r.fav_shops,
    budget_shirt: numOrNull(d.shopping?.budgetShirt, r.budget_shirt),
    budget_trousers: numOrNull(d.shopping?.budgetTrousers, r.budget_trousers),
    budget_shoes: numOrNull(d.shopping?.budgetShoes, r.budget_shoes),
    budget_jacket: numOrNull(d.shopping?.budgetJacket, r.budget_jacket),
    currency: d.shopping?.currency ?? r.currency,
  });

  const updated = await store.getProfileById(r.id);
  return res.json({ profile: await hydrateProfile(updated) });
});

router.post('/:id/photo', requireOwnedProfile, async (req, res) => {
  const { dataUrl, consent } = req.body || {};
  if (!dataUrl) {
    return res.status(400).json({ error: 'Please select or capture a photo first.' });
  }
  try {
    let savedPublicUrl = null;
    let savedPublicId = null;

    if (isCloudinaryConfigured()) {
      const uploaded = await uploadDataUrlToCloudinary(dataUrl, {
        folder: `my-wardrobe/profiles/${req.profileRow.id}`,
      });
      savedPublicUrl = uploaded.secureUrl;
      savedPublicId = uploaded.publicId;
      // Remove previous Cloudinary profile photo if any
      if (req.profileRow.photo_public_id) {
        await deleteFromCloudinary(req.profileRow.photo_public_id);
      }
    } else {
      const saved = saveValidatedDataUrl(dataUrl, config.uploadsDir, config.maxUploadBytes);
      savedPublicUrl = saved.publicUrl;
      if (req.profileRow.photo_path?.startsWith('/uploads/')) {
        safeDeleteUpload(req.profileRow.photo_path, config.uploadsDir);
      }
    }

    const store = getStore();
    await store.updateProfile(req.profileRow.id, req.user.id, {
      photo_path: savedPublicUrl,
      photo_public_id: savedPublicId,
      photo_consent: consent === false ? 0 : 1,
    });
    const updated = await store.getProfileById(req.profileRow.id);
    return res.json({ profile: await hydrateProfile(updated) });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not save photo.' });
  }
});

router.delete('/:id/photo', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  if (req.profileRow.photo_public_id) {
    await deleteFromCloudinary(req.profileRow.photo_public_id);
  } else if (req.profileRow.photo_path?.startsWith('/uploads/')) {
    safeDeleteUpload(req.profileRow.photo_path, config.uploadsDir);
  }
  await store.updateProfile(req.profileRow.id, req.user.id, { photo_path: null, photo_public_id: null });
  const updated = await store.getProfileById(req.profileRow.id);
  return res.json({ profile: await hydrateProfile(updated) });
});

router.post('/:id/memory', requireOwnedProfile, async (req, res) => {
  const schema = z.object({ note: z.string().trim().min(2, 'Write a short note to remember.').max(200) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid note.' });
  }
  const store = getStore();
  const memId = `mem_${crypto.randomUUID().slice(0, 12)}`;
  await store.createMemory({
    id: memId,
    profile_id: req.profileRow.id,
    note: parsed.data.note,
    source: 'manual',
    created_at: new Date().toISOString(),
  });
  const updated = await store.getProfileById(req.profileRow.id);
  return res.status(201).json({ profile: await hydrateProfile(updated) });
});

router.delete('/:id/memory/:memId', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  await store.deleteMemory(req.params.memId, req.profileRow.id);
  const updated = await store.getProfileById(req.profileRow.id);
  return res.json({ profile: await hydrateProfile(updated) });
});

router.post('/:id/memory/reset', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  await store.updateProfile(req.profileRow.id, req.user.id, {
    learned_likes_json: '{}',
    learned_dislikes_json: '{}',
  });
  const updated = await store.getProfileById(req.profileRow.id);
  return res.json({ profile: await hydrateProfile(updated) });
});

router.delete('/:id', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const garments = await store.getGarments(req.profileRow.id);
  for (const g of garments) {
    if (g.image_public_id) {
      await deleteFromCloudinary(g.image_public_id);
    } else if (g.image_path && g.image_path.startsWith('/uploads/')) {
      safeDeleteUpload(g.image_path, config.uploadsDir);
    }
  }
  if (req.profileRow.photo_public_id) {
    await deleteFromCloudinary(req.profileRow.photo_public_id);
  } else if (req.profileRow.photo_path?.startsWith('/uploads/')) {
    safeDeleteUpload(req.profileRow.photo_path, config.uploadsDir);
  }
  await store.deleteProfile(req.profileRow.id, req.user.id);
  return res.json({ ok: true });
});

export default router;
