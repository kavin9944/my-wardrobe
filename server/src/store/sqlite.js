// SQLite-backed store (local dev & tests). Thin async wrapper around db.js so
// routes can be shared between SQLite and Firestore backends.
import { getDb, resetDbHandle as resetDbHandleOrig, formatProfile, formatGarment, safeJsonParse } from '../db.js';

export function makeSqliteStore() {
  const db = () => getDb();

  return {
    backend: 'sqlite',

    // ----- users -----
    getUserByEmail: (email) => db().prepare('SELECT * FROM users WHERE email = ?').get(email),
    getUserByPhone: (phone) => db().prepare('SELECT * FROM users WHERE phone = ?').get(phone),
    createUser: ({ id, email, phone = null, password_hash, is_demo, created_at }) =>
      db().prepare('INSERT INTO users (id, email, phone, password_hash, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, email, phone, password_hash, is_demo ? 1 : 0, created_at),
    getUserById: (id) => db().prepare('SELECT * FROM users WHERE id = ?').get(id),
    linkUserPhone: (id, phone) =>
      db().prepare('UPDATE users SET phone = ? WHERE id = ?').run(phone, id),
    updateUserPassword: (id, password_hash) =>
      db().prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(password_hash, id),

    // ----- sessions -----
    createSession: ({ token_hash, user_id, expires_at, created_at }) =>
      db().prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(token_hash, user_id, expires_at, created_at),
    getSession: (tokenHash) => db().prepare('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash),
    deleteSession: (tokenHash) => db().prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash),
    getUserFromSession: (tokenHash) =>
      db()
        .prepare(
          `SELECT u.id, u.email, u.is_demo, u.created_at, s.expires_at
           FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ?`
        )
        .get(tokenHash),
    deleteExpiredSessions: () =>
      db().prepare("DELETE FROM sessions WHERE datetime(expires_at) < datetime('now')").run(),

    // ----- profiles -----
    getProfiles: (userId) =>
      db()
        .prepare(
          `SELECT p.*, (SELECT COUNT(*) FROM garments g WHERE g.profile_id = p.id) AS piece_count
           FROM profiles p WHERE p.user_id = ? ORDER BY p.created_at ASC`
        )
        .all(userId),
    getProfile: (id, userId) => db().prepare('SELECT * FROM profiles WHERE id = ? AND user_id = ?').get(id, userId),
    getProfileById: (id) => db().prepare('SELECT * FROM profiles WHERE id = ?').get(id),
    createProfile: (fields) => {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(fields)) {
        sets.push(k);
        vals.push(v);
      }
      return db()
        .prepare(
          `INSERT INTO profiles (${sets.join(', ')}) VALUES (${sets.map(() => '?').join(', ')})`
        )
        .run(...vals);
    },
    updateProfile: (id, userId, fields) => {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(fields)) {
        sets.push(`${k} = ?`);
        vals.push(v);
      }
      sets.push('updated_at = ?');
      vals.push(new Date().toISOString());
      vals.push(id, userId);
      return db().prepare(`UPDATE profiles SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...vals);
    },
    deleteProfile: (id, userId) => db().prepare('DELETE FROM profiles WHERE id = ? AND user_id = ?').run(id, userId),
    countGarments: (profileId) => db().prepare('SELECT COUNT(*) AS cnt FROM garments WHERE profile_id = ?').get(profileId).cnt,
    getGarmentRowsForGaps: (profileId) =>
      db()
        .prepare('SELECT category, sub_category AS subCategory, formality, style_tags_json, rain_safe AS rainSafe FROM garments WHERE profile_id = ?')
        .all(profileId),

    // ----- garments -----
    getGarments: (profileId) => db().prepare('SELECT * FROM garments WHERE profile_id = ? ORDER BY created_at DESC').all(profileId),
    getGarment: (id, profileId) => db().prepare('SELECT * FROM garments WHERE id = ? AND profile_id = ?').get(id, profileId),
    createGarment: (fields) => {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(fields)) {
        sets.push(k);
        vals.push(v);
      }
      return db()
        .prepare(
          `INSERT INTO garments (${sets.join(', ')}) VALUES (${sets.map(() => '?').join(', ')})`
        )
        .run(...vals);
    },
    updateGarment: (id, profileId, fields) => {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(fields)) {
        sets.push(`${k} = ?`);
        vals.push(v);
      }
      vals.push(id, profileId);
      return db().prepare(`UPDATE garments SET ${sets.join(', ')} WHERE id = ? AND profile_id = ?`).run(...vals);
    },
    deleteGarment: (id, profileId) => db().prepare('DELETE FROM garments WHERE id = ? AND profile_id = ?').run(id, profileId),
    incrementGarmentWear: (id, profileId, now) =>
      db().prepare('UPDATE garments SET wear_count = wear_count + 1, last_worn_at = ? WHERE id = ? AND profile_id = ?').run(now, id, profileId),
    decrementGarmentWear: (id, profileId) =>
      db().prepare('UPDATE garments SET wear_count = MAX(0, wear_count - 1) WHERE id = ? AND profile_id = ?').run(id, profileId),

    // ----- memories -----
    getMemories: (profileId) =>
      db().prepare('SELECT id, note, source, created_at FROM memories WHERE profile_id = ? ORDER BY created_at DESC').all(profileId),
    createMemory: ({ id, profile_id, note, source, created_at }) =>
      db().prepare('INSERT INTO memories (id, profile_id, note, source, created_at) VALUES (?, ?, ?, ?, ?)').run(id, profile_id, note, source, created_at),
    deleteMemory: (id, profileId) => db().prepare('DELETE FROM memories WHERE id = ? AND profile_id = ?').run(id, profileId),

    // ----- ai_connections -----
    getAiConnection: (profileId, provider) =>
      db().prepare('SELECT * FROM ai_connections WHERE profile_id = ? AND provider = ?').get(profileId, provider),
    getAiConnectionAny: (profileId) =>
      db().prepare('SELECT * FROM ai_connections WHERE profile_id = ? AND status = ? LIMIT 1').get(profileId, 'connected'),
    createOrUpdateAiConnection: (fields) =>
      db()
        .prepare(
          `INSERT INTO ai_connections (id, profile_id, provider, api_key_enc, key_hint, model, status, last_tested_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(profile_id, provider) DO UPDATE SET
             api_key_enc = excluded.api_key_enc,
             key_hint = excluded.key_hint,
             model = excluded.model,
             status = excluded.status,
             last_tested_at = excluded.last_tested_at`
        )
        .run(
          fields.id,
          fields.profile_id,
          fields.provider,
          fields.api_key_enc,
          fields.key_hint,
          fields.model,
          fields.status,
          fields.last_tested_at,
          fields.created_at
        ),
    deleteAiConnection: (profileId, provider) =>
      db().prepare('DELETE FROM ai_connections WHERE profile_id = ? AND provider = ?').run(profileId, provider),
    updateAiConnectionLastTested: (profileId, provider, status, lastTestedAt) =>
      db().prepare('UPDATE ai_connections SET last_tested_at = ?, status = ? WHERE profile_id = ? AND provider = ?').run(lastTestedAt, status, profileId, provider),

    // ----- daily_outfits -----
    getDailyOutfit: (profileId, date) =>
      db().prepare('SELECT * FROM daily_outfits WHERE profile_id = ? AND outfit_date = ?').get(profileId, date),
    getDailyOutfitById: (id) => db().prepare('SELECT * FROM daily_outfits WHERE id = ?').get(id),
    getDailyOutfits: (profileId, start, end) => {
      if (start && end) {
        return db()
          .prepare('SELECT * FROM daily_outfits WHERE profile_id = ? AND outfit_date >= ? AND outfit_date <= ? ORDER BY outfit_date ASC')
          .all(profileId, start, end);
      }
      return db().prepare('SELECT * FROM daily_outfits WHERE profile_id = ? ORDER BY outfit_date ASC').all(profileId);
    },
    createOrUpdateDailyOutfit: (fields) => {
      const clean = {};
      for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined) clean[k] = v;
      }
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(clean)) {
        sets.push(k);
        vals.push(v);
      }
      return db()
        .prepare(
          `INSERT INTO daily_outfits (${sets.join(', ')}) VALUES (${sets.map(() => '?').join(', ')})
           ON CONFLICT(profile_id, outfit_date) DO UPDATE SET
             ${sets.filter((k) => k !== 'id' && k !== 'profile_id' && k !== 'outfit_date').map((k) => `${k} = excluded.${k}`).join(', ')}`
        )
        .run(...vals);
    },
    updateDailyOutfit: (id, fields) => {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(fields)) {
        sets.push(`${k} = ?`);
        vals.push(v);
      }
      vals.push(id);
      return db().prepare(`UPDATE daily_outfits SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    },
    deleteDailyOutfit: (id) => db().prepare('DELETE FROM daily_outfits WHERE id = ?').run(id),

    // ----- stylist_messages -----
    getStylistMessages: (profileId) =>
      db().prepare('SELECT * FROM stylist_messages WHERE profile_id = ? ORDER BY created_at ASC').all(profileId),
    createStylistMessage: ({ id, profile_id, role, content, outfits_json, missing_items_json, created_at }) =>
      db().prepare('INSERT INTO stylist_messages (id, profile_id, role, content, outfits_json, missing_items_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, profile_id, role, content, outfits_json, missing_items_json, created_at),
    updateStylistMessage: (id, fields) => {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(fields)) {
        sets.push(`${k} = ?`);
        vals.push(v);
      }
      vals.push(id);
      return db().prepare(`UPDATE stylist_messages SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    },
    deleteStylistMessages: (profileId) => db().prepare('DELETE FROM stylist_messages WHERE profile_id = ?').run(profileId),

    // ----- tryon_renders -----
    createTryonRender: ({ id, profile_id, garment_ids_json, mode, image_path, created_at }) =>
      db().prepare('INSERT INTO tryon_renders (id, profile_id, garment_ids_json, mode, image_path, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, profile_id, garment_ids_json, mode, image_path, created_at),

    // ----- wear_history -----
    getWearHistory: (profileId) =>
      db().prepare('SELECT * FROM wear_history WHERE profile_id = ? ORDER BY created_at DESC LIMIT 30').all(profileId),
    createWearHistory: ({ id, profile_id, outfit_date, garment_ids_json, occasion, created_at }) =>
      db().prepare('INSERT INTO wear_history (id, profile_id, outfit_date, garment_ids_json, occasion, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, profile_id, outfit_date, garment_ids_json, occasion, created_at),
    deleteLatestWearHistoryForDate: (profileId, outfitDate) => {
      const latest = db()
        .prepare('SELECT id FROM wear_history WHERE profile_id = ? AND outfit_date = ? ORDER BY created_at DESC LIMIT 1')
        .get(profileId, outfitDate);
      if (latest?.id) {
        return db().prepare('DELETE FROM wear_history WHERE id = ?').run(latest.id);
      }
      return { changes: 0 };
    },

    // ----- capture_sessions -----
    getCaptureSession: (id, userId) => db().prepare('SELECT * FROM capture_sessions WHERE id = ? AND user_id = ?').get(id, userId),
    getCaptureSessionByToken: (tokenHash) =>
      db()
        .prepare(
          `SELECT cs.*, p.name AS profile_name, p.styles_json AS profile_styles_json
           FROM capture_sessions cs JOIN profiles p ON p.id = cs.profile_id
           WHERE cs.token_hash = ?`
        )
        .get(tokenHash),
    createCaptureSession: ({ id, token_hash, user_id, profile_id, status, connected_at, created_at, expires_at, photo_count }) =>
      db()
        .prepare(
          `INSERT INTO capture_sessions (id, token_hash, user_id, profile_id, status, connected_at, created_at, expires_at, photo_count)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, token_hash, user_id, profile_id, status, connected_at, created_at, expires_at, photo_count),
    updateCaptureSession: (id, fields) => {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(fields)) {
        sets.push(`${k} = ?`);
        vals.push(v);
      }
      vals.push(id);
      return db().prepare(`UPDATE capture_sessions SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    },
    expireCaptureSessions: () => {
      const now = new Date().toISOString();
      return db().prepare("UPDATE capture_sessions SET status = 'expired' WHERE status = 'active' AND expires_at <= ?").run(now);
    },
    revokeCaptureSession: (sessionId) => db().prepare("UPDATE capture_sessions SET status = 'revoked' WHERE id = ? AND status = 'active'").run(sessionId),

    // util
    close: () => {
      try {
        resetDbHandleOrig();
      } catch {
        // ignore
      }
    },
  };
}

export { formatProfile, formatGarment, safeJsonParse };
