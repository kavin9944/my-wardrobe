// One-time migration: copy local SQLite data (server/data/dayrack.sqlite) into
// Firebase Cloud Firestore, uploading local garment/profile photos to Cloudinary.
//
// Usage:
//   # Dry run (recommended first)
//   DB_BACKEND=firestore FIREBASE_CREDENTIALS_JSON='<json>' node server/scripts/migrate-sqlite-to-firestore.mjs
//
//   # Apply
//   DB_BACKEND=firestore FIREBASE_CREDENTIALS_JSON='<json>' node server/scripts/migrate-sqlite-to-firestore.mjs --apply
//
// Idempotent: re-running won't duplicate documents. Skips sessions and
// ai_connections (encrypted keys are bound to the local DAYRACK_SECRET and must
// be reconnected on the live app via You → Your AI → Gemini → Connect).

import { createApp } from '../src/index.js';
import { getDb, resetDbHandle, formatProfile, formatGarment, safeJsonParse } from '../src/db.js';
import { getStore, resetStoreHandle, resolveBackend } from '../src/store/index.js';
import {
  isCloudinaryConfigured,
  uploadDataUrlToCloudinary,
  deleteFromCloudinary,
} from '../src/services/cloudinary.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SQLITE_PATH = path.resolve(ROOT_DIR, 'data', 'dayrack.sqlite');

const APPLY = process.argv.includes('--apply');
const DRY_RUN = !APPLY;

function log(msg) {
  const prefix = DRY_RUN ? '[dry-run] ' : '[apply] ';
  console.log(`${prefix}${msg}`);
}

async function main() {
  // Read all source data via SQLite (getDb() always uses node:sqlite regardless of DB_BACKEND)
  process.env.DB_BACKEND = 'auto';
  resetStoreHandle();
  resetDbHandle();

  if (!fs.existsSync(SQLITE_PATH)) {
    console.error(`Source SQLite not found: ${SQLITE_PATH}`);
    process.exit(1);
  }

  const db = getDb();
  log(`Reading source SQLite: ${SQLITE_PATH}`);

  // Read all source data
  const users = db.prepare('SELECT * FROM users').all();
  const profiles = db.prepare('SELECT * FROM profiles').all();
  const garments = db.prepare('SELECT * FROM garments').all();
  const memories = db.prepare('SELECT * FROM memories').all();
  const dailyOutfits = db.prepare('SELECT * FROM daily_outfits').all();
  const stylistMessages = db.prepare('SELECT * FROM stylist_messages').all();
  const wearHistory = db.prepare('SELECT * FROM wear_history').all();
  const captureSessions = db.prepare('SELECT * FROM capture_sessions').all();
  const aiConnections = db.prepare('SELECT * FROM ai_connections').all();

  log(`Users: ${users.length}, Profiles: ${profiles.length}, Garments: ${garments.length}`);
  log(`Memories: ${memories.length}, Daily outfits: ${dailyOutfits.length}, Stylist messages: ${stylistMessages.length}`);
  log(`Wear history: ${wearHistory.length}, Capture sessions: ${captureSessions.length}, AI connections: ${aiConnections.length}`);

  // Switch to Firestore for writing (uses FIREBASE_CREDENTIALS_JSON env var or root serviceAccountKey.json)
  if (resolveBackend() !== 'firestore') {
    console.error('Firestore backend not active. Set FIREBASE_CREDENTIALS_JSON or place server/serviceAccountKey.json.');
    process.exit(1);
  }
  resetStoreHandle();
  const store = getStore();
  log(`Write backend: ${store.backend}`);

  let uploaded = 0;
  let skipped = 0;

  // Helper: upload a local file to Cloudinary and return { secureUrl, publicId }
  async function uploadLocalFile(filePath) {
    if (!isCloudinaryConfigured()) {
      log(`  Cloudinary not configured - skipping upload for ${filePath}`);
      return null;
    }
    const dataUrl = `data:image/${path.extname(filePath).slice(1)};base64,${fs.readFileSync(filePath).toString('base64')}`;
    try {
      const result = await uploadDataUrlToCloudinary(dataUrl, { folder: 'my-wardrobe/migration' });
      uploaded += 1;
      return result;
    } catch (err) {
      log(`  Upload failed for ${filePath}: ${err.message}`);
      return null;
    }
  }

  // ---- Users ----
  for (const u of users) {
    if (DRY_RUN) { log(`  would create user ${u.id} (${u.email})`); continue; }
    await store.createUser({
      id: u.id,
      email: u.email,
      password_hash: u.password_hash,
      is_demo: u.is_demo,
      created_at: u.created_at,
    });
    log(`  created user ${u.id} (${u.email})`);
  }

  // ---- Profiles ----
  for (const p of profiles) {
    let photoPath = p.photo_path;
    let photoPublicId = p.photo_public_id || null;

    // Upload local profile photos to Cloudinary
    if (photoPath && photoPath.startsWith('/uploads/')) {
      const localFile = path.resolve(ROOT_DIR, photoPath.slice(1));
      if (fs.existsSync(localFile)) {
        const result = await uploadLocalFile(localFile);
        if (result) {
          photoPath = result.secureUrl;
          photoPublicId = result.publicId;
        }
      }
    }

    if (DRY_RUN) { log(`  would create profile ${p.id} (${p.name})`); continue; }
    await store.createProfile({
      id: p.id,
      user_id: p.user_id,
      name: p.name,
      wear_type: p.wear_type,
      styles_json: p.styles_json,
      town: p.town,
      latitude: p.latitude,
      longitude: p.longitude,
      photo_path: photoPath,
      photo_public_id: photoPublicId,
      photo_consent: p.photo_consent,
      avatar_variant: p.avatar_variant,
      size_shirt: p.size_shirt,
      size_tshirt: p.size_tshirt,
      size_trousers: p.size_trousers,
      size_shoes: p.size_shoes,
      size_jacket: p.size_jacket,
      fit_notes: p.fit_notes,
      morning_alert_time: p.morning_alert_time,
      morning_alert_enabled: p.morning_alert_enabled,
      calendar_url_enc: p.calendar_url_enc,
      calendar_last_sync: p.calendar_last_sync,
      calendar_events_json: p.calendar_events_json,
      fav_shops: p.fav_shops,
      budget_shirt: p.budget_shirt,
      budget_trousers: p.budget_trousers,
      budget_shoes: p.budget_shoes,
      budget_jacket: p.budget_jacket,
      currency: p.currency,
      learned_likes_json: p.learned_likes_json,
      learned_dislikes_json: p.learned_dislikes_json,
      onboarded: p.onboarded,
      created_at: p.created_at,
      updated_at: p.updated_at,
    });
    log(`  created profile ${p.id} (${p.name})`);
  }

  // ---- Garments ----
  for (const g of garments) {
    let imagePath = g.image_path;
    let imagePublicId = g.image_public_id || null;

    // Upload local garment photos to Cloudinary
    if (imagePath && imagePath.startsWith('/uploads/')) {
      const localFile = path.resolve(ROOT_DIR, imagePath.slice(1));
      if (fs.existsSync(localFile)) {
        const result = await uploadLocalFile(localFile);
        if (result) {
          imagePath = result.secureUrl;
          imagePublicId = result.publicId;
        }
      }
    }

    if (DRY_RUN) { log(`  would create garment ${g.id} (${g.name})`); continue; }
    await store.createGarment({
      id: g.id,
      profile_id: g.profile_id,
      name: g.name,
      category: g.category,
      sub_category: g.sub_category,
      color: g.color,
      secondary_color: g.secondary_color,
      brand: g.brand,
      style_tags_json: g.style_tags_json,
      seasons_json: g.seasons_json,
      formality: g.formality,
      warmth: g.warmth,
      rain_safe: g.rain_safe,
      fabric: g.fabric,
      no_iron: g.no_iron,
      status: g.status,
      image_path: imagePath,
      image_public_id: imagePublicId,
      wear_count: g.wear_count,
      last_worn_at: g.last_worn_at,
      notes: g.notes,
      source_url: g.source_url,
      created_at: g.created_at,
    });
    log(`  created garment ${g.id} (${g.name})`);
  }

  // ---- Memories ----
  for (const m of memories) {
    if (DRY_RUN) { log(`  would create memory ${m.id}`); continue; }
    await store.createMemory({
      id: m.id,
      profile_id: m.profile_id,
      note: m.note,
      source: m.source,
      created_at: m.created_at,
    });
  }

  // ---- Daily outfits ----
  for (const o of dailyOutfits) {
    if (DRY_RUN) { log(`  would create daily_outfit ${o.id}`); continue; }
    await store.createOrUpdateDailyOutfit({
      id: o.id,
      profile_id: o.profile_id,
      outfit_date: o.outfit_date,
      garment_ids_json: o.garment_ids_json,
      pinned_ids_json: o.pinned_ids_json,
      occasions_json: o.occasions_json,
      weather_summary: o.weather_summary,
      weather_temp_min: o.weather_temp_min,
      weather_temp_max: o.weather_temp_max,
      weather_is_wet: o.weather_is_wet,
      rationale: o.rationale,
      missing_items_json: o.missing_items_json,
      status: o.status,
      feedback: o.feedback,
      created_at: o.created_at,
      updated_at: o.updated_at,
    });
  }

  // ---- Stylist messages ----
  for (const m of stylistMessages) {
    if (DRY_RUN) { log(`  would create stylist_message ${m.id}`); continue; }
    await store.createStylistMessage({
      id: m.id,
      profile_id: m.profile_id,
      role: m.role,
      content: m.content,
      outfits_json: m.outfits_json,
      missing_items_json: m.missing_items_json,
      created_at: m.created_at,
    });
  }

  // ---- Wear history ----
  for (const h of wearHistory) {
    if (DRY_RUN) { log(`  would create wear_history ${h.id}`); continue; }
    await store.createWearHistory({
      id: h.id,
      profile_id: h.profile_id,
      outfit_date: h.outfit_date,
      garment_ids_json: h.garment_ids_json,
      occasion: h.occasion,
      created_at: h.created_at,
    });
  }

  // ---- Capture sessions (SKIP ai_connections - keys are encrypted with local secret) ----
  for (const s of captureSessions) {
    if (DRY_RUN) { log(`  would create capture_session ${s.id}`); continue; }
    await store.createCaptureSession({
      id: s.id,
      token_hash: s.token_hash,
      user_id: s.user_id,
      profile_id: s.profile_id,
      status: s.status,
      connected_at: s.connected_at,
      created_at: s.created_at,
      expires_at: s.expires_at,
      photo_count: s.photo_count,
    });
  }

  log(`\n${DRY_RUN ? 'Dry run complete' : 'Migration complete'}`);
  log(`Photos uploaded to Cloudinary: ${uploaded}`);
  if (DRY_RUN) {
    log('\nRe-run with --apply to write to Firestore.');
  }

  // Close
  try { store.close(); } catch {}
  try { resetDbHandle(); } catch {}
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
