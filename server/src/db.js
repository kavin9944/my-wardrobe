import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

let _db = null;

export function getDb(customPath) {
  if (_db && !customPath) return _db;
  const dbPath = customPath || config.dbPath;
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  if (!customPath) _db = db;
  return db;
}

export function resetDbHandle() {
  if (_db) {
    try {
      _db.close();
    } catch {
      // ignore
    }
    _db = null;
  }
}

export function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      wear_type TEXT NOT NULL DEFAULT 'Both',
      styles_json TEXT NOT NULL DEFAULT '["Smart casual"]',
      town TEXT NOT NULL DEFAULT 'Bengaluru',
      latitude REAL,
      longitude REAL,
      photo_path TEXT,
      photo_consent INTEGER NOT NULL DEFAULT 0,
      avatar_variant TEXT NOT NULL DEFAULT 'wave',
      size_shirt TEXT NOT NULL DEFAULT '',
      size_tshirt TEXT NOT NULL DEFAULT '',
      size_trousers TEXT NOT NULL DEFAULT '',
      size_shoes TEXT NOT NULL DEFAULT '',
      size_jacket TEXT NOT NULL DEFAULT '',
      fit_notes TEXT NOT NULL DEFAULT '',
      morning_alert_time TEXT NOT NULL DEFAULT '07:30',
      morning_alert_enabled INTEGER NOT NULL DEFAULT 0,
      calendar_url_enc TEXT,
      calendar_last_sync TEXT,
      calendar_events_json TEXT NOT NULL DEFAULT '[]',
      fav_shops TEXT NOT NULL DEFAULT '',
      budget_shirt INTEGER,
      budget_trousers INTEGER,
      budget_shoes INTEGER,
      budget_jacket INTEGER,
      currency TEXT NOT NULL DEFAULT 'INR',
      learned_likes_json TEXT NOT NULL DEFAULT '{}',
      learned_dislikes_json TEXT NOT NULL DEFAULT '{}',
      onboarded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      note TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_connections (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      api_key_enc TEXT NOT NULL,
      key_hint TEXT NOT NULL,
      model TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'connected',
      last_tested_at TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(profile_id, provider),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS garments (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      sub_category TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'navy',
      secondary_color TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      style_tags_json TEXT NOT NULL DEFAULT '["Smart casual"]',
      seasons_json TEXT NOT NULL DEFAULT '["All season"]',
      formality INTEGER NOT NULL DEFAULT 2,
      warmth INTEGER NOT NULL DEFAULT 2,
      rain_safe INTEGER NOT NULL DEFAULT 0,
      fabric TEXT,
      no_iron INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'clean',
      image_path TEXT,
      wear_count INTEGER NOT NULL DEFAULT 0,
      last_worn_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS daily_outfits (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      outfit_date TEXT NOT NULL,
      garment_ids_json TEXT NOT NULL DEFAULT '[]',
      pinned_ids_json TEXT NOT NULL DEFAULT '[]',
      occasions_json TEXT NOT NULL DEFAULT '[]',
      weather_summary TEXT NOT NULL DEFAULT '',
      weather_temp_min REAL,
      weather_temp_max REAL,
      weather_is_wet INTEGER NOT NULL DEFAULT 0,
      rationale TEXT NOT NULL DEFAULT '',
      missing_items_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'suggested',
      feedback TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(profile_id, outfit_date),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stylist_messages (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      outfits_json TEXT NOT NULL DEFAULT '[]',
      missing_items_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tryon_renders (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      garment_ids_json TEXT NOT NULL DEFAULT '[]',
      mode TEXT NOT NULL DEFAULT 'studio_preview',
      image_path TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wear_history (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      outfit_date TEXT NOT NULL,
      garment_ids_json TEXT NOT NULL DEFAULT '[]',
      occasion TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS capture_sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      connected_at TEXT,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      photo_count INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_profiles_user ON profiles(user_id);
    CREATE INDEX IF NOT EXISTS idx_garments_profile ON garments(profile_id);
    CREATE INDEX IF NOT EXISTS idx_messages_profile ON stylist_messages(profile_id);
    CREATE INDEX IF NOT EXISTS idx_wear_profile ON wear_history(profile_id, outfit_date);
    CREATE INDEX IF NOT EXISTS idx_capture_sessions_profile ON capture_sessions(profile_id);
    CREATE INDEX IF NOT EXISTS idx_capture_sessions_token ON capture_sessions(token_hash);
  `);

  // Safe non-destructive migrations for existing SQLite databases
  const garmentCols = new Set(db.prepare('PRAGMA table_info(garments)').all().map((c) => c.name));
  if (!garmentCols.has('fabric')) {
    db.exec('ALTER TABLE garments ADD COLUMN fabric TEXT;');
  }
  if (!garmentCols.has('no_iron')) {
    db.exec('ALTER TABLE garments ADD COLUMN no_iron INTEGER NOT NULL DEFAULT 0;');
  }
  if (!garmentCols.has('image_public_id')) {
    db.exec('ALTER TABLE garments ADD COLUMN image_public_id TEXT;');
  }
  const profileCols = new Set(db.prepare('PRAGMA table_info(profiles)').all().map((c) => c.name));
  if (!profileCols.has('photo_public_id')) {
    db.exec('ALTER TABLE profiles ADD COLUMN photo_public_id TEXT;');
  }
  const userCols = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  if (!userCols.has('phone')) {
    db.exec('ALTER TABLE users ADD COLUMN phone TEXT;');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL;');
  }
}

export function safeJsonParse(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

export function formatProfile(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    wearType: row.wear_type,
    styles: safeJsonParse(row.styles_json, []),
    town: row.town,
    latitude: row.latitude,
    longitude: row.longitude,
    photoPath: row.photo_path || null,
    photoConsent: Boolean(row.photo_consent),
    avatarVariant: row.avatar_variant || 'wave',
    sizes: {
      shirt: row.size_shirt || '',
      tshirt: row.size_tshirt || '',
      trousers: row.size_trousers || '',
      shoes: row.size_shoes || '',
      jacket: row.size_jacket || '',
      fitNotes: row.fit_notes || '',
    },
    day: {
      area: row.town || '',
      morningAlertTime: row.morning_alert_time || '07:30',
      morningAlertEnabled: Boolean(row.morning_alert_enabled),
    },
    calendar: {
      connected: Boolean(row.calendar_url_enc),
      lastSync: row.calendar_last_sync || null,
      hints: safeJsonParse(row.calendar_events_json, []),
    },
    shopping: {
      favShops: row.fav_shops || '',
      budgetShirt: row.budget_shirt ?? '',
      budgetTrousers: row.budget_trousers ?? '',
      budgetShoes: row.budget_shoes ?? '',
      budgetJacket: row.budget_jacket ?? '',
      currency: row.currency || 'INR',
    },
    learned: {
      likes: safeJsonParse(row.learned_likes_json, {}),
      dislikes: safeJsonParse(row.learned_dislikes_json, {}),
    },
    onboarded: Boolean(row.onboarded),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function formatGarment(row) {
  if (!row) return null;
  return {
    id: row.id,
    profileId: row.profile_id,
    name: row.name,
    category: row.category,
    subCategory: row.sub_category || '',
    color: row.color,
    secondaryColor: row.secondary_color || '',
    brand: row.brand || '',
    styleTags: safeJsonParse(row.style_tags_json, []),
    seasons: safeJsonParse(row.seasons_json, []),
    formality: row.formality,
    warmth: row.warmth,
    rainSafe: Boolean(row.rain_safe),
    fabric: row.fabric || null,
    noIron: Boolean(row.no_iron),
    status: row.status,
    imagePath: row.image_path || null,
    imagePublicId: row.image_public_id || null,
    wearCount: row.wear_count,
    lastWornAt: row.last_worn_at || null,
    notes: row.notes || '',
    sourceUrl: row.source_url || '',
    createdAt: row.created_at,
  };
}
