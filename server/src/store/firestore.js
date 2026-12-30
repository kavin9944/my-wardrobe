// Firebase Cloud Firestore-backed store (production on Render).
// Mirrors the SQLite store method-for-method so routes are backend-agnostic.
// Credentials are loaded from FIREBASE_CREDENTIALS_JSON env var with a local
// server/serviceAccountKey.json fallback. Neither is ever committed.
//
// All document IDs match the natural keys used by SQLite (e.g.
// daily_outfits use `day_<profileId>_<date>`) so the UNIQUE(profile_id,
// outfit_date) rule is preserved without composite indexes. Composite lookups
// (profile_id + provider / date range) are resolved by querying on profile_id
// and filtering in memory - datasets are small, so no Firestore indexes are
// required.
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVICE_KEY_PATH = path.resolve(__dirname, '..', '..', '..', 'serviceAccountKey.json');

let _db = null;

function loadServiceAccount() {
  const raw = process.env.FIREBASE_CREDENTIALS_JSON;
  if (raw && raw.trim()) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Render may paste pretty-printed JSON with real newlines; normalize.
      try {
        parsed = JSON.parse(String(raw).replace(/\r?\n/g, '\\n'));
      } catch (err) {
        throw new Error('FIREBASE_CREDENTIALS_JSON is not valid JSON: ' + err.message);
      }
    }
    if (!parsed || !parsed.project_id || !parsed.private_key || !parsed.client_email) {
      throw new Error('FIREBASE_CREDENTIALS_JSON is missing project_id/private_key/client_email.');
    }
    return parsed;
  }
  if (fs.existsSync(SERVICE_KEY_PATH)) {
    return JSON.parse(fs.readFileSync(SERVICE_KEY_PATH, 'utf8'));
  }
  throw new Error(
    'No Firebase credentials found. Set FIREBASE_CREDENTIALS_JSON in Render, or place server/serviceAccountKey.json locally.'
  );
}

function firestoreDb() {
  if (_db) return _db;
  if (getApps().length === 0) {
    initializeApp({ credential: cert(loadServiceAccount()) });
  }
  _db = getFirestore();
  return _db;
}

export async function verifyFirebaseIdToken(idToken) {
  firestoreDb();
  return getAuth().verifyIdToken(idToken);
}

function docRef(collection, id) {
  return firestoreDb().collection(collection).doc(String(id));
}

function collectionRef(collection) {
  return firestoreDb().collection(collection);
}

function rowFromDoc(doc) {
  if (!doc || !doc.exists) return null;
  const data = doc.data() || {};
  // Convert Firestore Timestamps to ISO strings (SQLite parity).
  const out = { id: doc.id };
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v.toDate === 'function') out[k] = v.toDate().toISOString();
    else out[k] = v;
  }
  return out;
}

function rowsFromSnapshot(snapshot) {
  return snapshot.docs.map((d) => rowFromDoc(d)).filter(Boolean);
}

function toFirestoreValue(v) {
  // Store everything as primitives/JSON strings; avoid Firestore special types
  // so reads are plain objects identical to SQLite rows.
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

function flattenFields(fields) {
  const data = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    data[k] = toFirestoreValue(v);
  }
  return data;
}

export function makeFirestoreStore() {
  return {
    backend: 'firestore',

    // ----- users -----
    async getUserByEmail(email) {
      const snap = await collectionRef('users').where('email', '==', email).limit(1).get();
      if (snap.empty) return null;
      return rowFromDoc(snap.docs[0]);
    },
    async getUserByPhone(phone) {
      const snap = await collectionRef('users').where('phone', '==', phone).limit(1).get();
      if (snap.empty) return null;
      return rowFromDoc(snap.docs[0]);
    },
    async createUser({ id, email, phone = null, password_hash, is_demo, created_at }) {
      await docRef('users', id).set({
        id, email, phone, password_hash, is_demo: is_demo ? 1 : 0, created_at,
      });
    },
    async getUserById(id) {
      return rowFromDoc(await docRef('users', id).get());
    },
    async linkUserPhone(id, phone) {
      await docRef('users', id).update({ phone });
    },
    async updateUserPassword(id, password_hash) {
      await docRef('users', id).update({ password_hash });
    },

    // ----- sessions -----
    async createSession({ token_hash, user_id, expires_at, created_at }) {
      await docRef('sessions', token_hash).set({
        token_hash, user_id, expires_at, created_at,
      });
    },
    async getSession(tokenHash) {
      return rowFromDoc(await docRef('sessions', tokenHash).get());
    },
    async deleteSession(tokenHash) {
      await docRef('sessions', tokenHash).delete();
    },
    async getUserFromSession(tokenHash) {
      const session = await this.getSession(tokenHash);
      if (!session) return null;
      if (new Date(session.expires_at).getTime() < Date.now()) {
        await this.deleteSession(tokenHash);
        return null;
      }
      const user = await this.getUserById(session.user_id);
      if (!user) return null;
      return {
        id: user.id,
        email: user.email,
        isDemo: Boolean(user.is_demo),
        createdAt: user.created_at,
      };
    },
    async deleteExpiredSessions() {
      const snap = await collectionRef('sessions').get();
      const batch = firestoreDb().batch();
      let count = 0;
      const nowMs = Date.now();
      for (const doc of snap.docs) {
        const row = rowFromDoc(doc);
        if (row && new Date(row.expires_at).getTime() < nowMs) {
          batch.delete(doc.ref);
          count += 1;
        }
      }
      if (count > 0) await batch.commit();
      return count;
    },

    // ----- profiles -----
    async getProfiles(userId) {
      const snap = await collectionRef('profiles').where('user_id', '==', userId).get();
      const rows = rowsFromSnapshot(snap).sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
      // piece_count per profile
      const out = [];
      for (const row of rows) {
        const gc = await collectionRef('garments').where('profile_id', '==', row.id).count().get();
        out.push({ ...row, piece_count: gc.data().count });
      }
      return out;
    },
    async getProfile(id, userId) {
      const row = rowFromDoc(await docRef('profiles', id).get());
      if (!row || row.user_id !== userId) return null;
      return row;
    },
    async getProfileById(id) {
      return rowFromDoc(await docRef('profiles', id).get());
    },
    async createProfile(fields) {
      await docRef('profiles', fields.id).set(flattenFields(fields));
    },
    async updateProfile(id, userId, fields) {
      const data = { ...flattenFields(fields), updated_at: new Date().toISOString() };
      await docRef('profiles', id).update(data);
    },
    async deleteProfile(id, userId) {
      const childCollections = [
        'garments',
        'memories',
        'ai_connections',
        'daily_outfits',
        'stylist_messages',
        'tryon_renders',
        'wear_history',
        'capture_sessions',
      ];
      for (const col of childCollections) {
        const snap = await collectionRef(col).where('profile_id', '==', id).get();
        if (!snap.empty) {
          const batch = firestoreDb().batch();
          for (const doc of snap.docs) batch.delete(doc.ref);
          await batch.commit();
        }
      }
      await docRef('profiles', id).delete();
    },
    async countGarments(profileId) {
      const snap = await collectionRef('garments').where('profile_id', '==', profileId).count().get();
      return snap.data().count;
    },
    async getGarmentRowsForGaps(profileId) {
      const snap = await collectionRef('garments').where('profile_id', '==', profileId).get();
      return rowsFromSnapshot(snap).map((g) => ({
        category: g.category,
        subCategory: g.sub_category,
        formality: g.formality,
        style_tags_json: g.style_tags_json,
        rainSafe: g.rain_safe,
      }));
    },

    // ----- garments -----
    async getGarments(profileId) {
      const snap = await collectionRef('garments').where('profile_id', '==', profileId).get();
      return rowsFromSnapshot(snap).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    },
    async getGarment(id, profileId) {
      const row = rowFromDoc(await docRef('garments', id).get());
      if (!row || row.profile_id !== profileId) return null;
      return row;
    },
    async createGarment(fields) {
      await docRef('garments', fields.id).set(flattenFields(fields));
    },
    async updateGarment(id, profileId, fields) {
      const data = flattenFields(fields);
      await docRef('garments', id).update(data);
    },
    async deleteGarment(id, profileId) {
      await docRef('garments', id).delete();
    },
    async incrementGarmentWear(id, profileId, now) {
      await docRef('garments', id).update({ wear_count: FieldValue.increment(1), last_worn_at: now });
    },
    async decrementGarmentWear(id, profileId) {
      const snap = await docRef('garments', id).get();
      if (!snap.exists) return;
      const row = snap.data();
      if (row.profile_id !== profileId) return;
      const nextCount = Math.max(0, Number(row.wear_count || 0) - 1);
      await docRef('garments', id).update({ wear_count: nextCount });
    },

    // ----- memories -----
    async getMemories(profileId) {
      const snap = await collectionRef('memories').where('profile_id', '==', profileId).get();
      return rowsFromSnapshot(snap).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    },
    async createMemory({ id, profile_id, note, source, created_at }) {
      await docRef('memories', id).set({ id, profile_id, note, source, created_at });
    },
    async deleteMemory(id, profileId) {
      await docRef('memories', id).delete();
    },

    // ----- ai_connections -----
    async getAiConnection(profileId, provider) {
      const snap = await collectionRef('ai_connections').where('profile_id', '==', profileId).get();
      return rowsFromSnapshot(snap).find((r) => r.provider === provider) || null;
    },
    async getAiConnectionAny(profileId) {
      const snap = await collectionRef('ai_connections').where('profile_id', '==', profileId).get();
      return rowsFromSnapshot(snap).find((r) => r.status === 'connected') || null;
    },
    async createOrUpdateAiConnection(fields) {
      const id = `ai_${fields.profile_id}_${fields.provider}`;
      await docRef('ai_connections', id).set(flattenFields({ ...fields, id }), { merge: true });
    },
    async deleteAiConnection(profileId, provider) {
      const snap = await collectionRef('ai_connections').where('profile_id', '==', profileId).get();
      for (const doc of snap.docs) {
        if (doc.data()?.provider === provider) await doc.ref.delete();
      }
    },
    async updateAiConnectionLastTested(profileId, provider, status, lastTestedAt) {
      const snap = await collectionRef('ai_connections').where('profile_id', '==', profileId).get();
      for (const doc of snap.docs) {
        if (doc.data()?.provider === provider) {
          await doc.ref.update({ status, last_tested_at: lastTestedAt });
        }
      }
    },

    // ----- daily_outfits -----
    async getDailyOutfit(profileId, date) {
      const id = `day_${profileId}_${date}`;
      return rowFromDoc(await docRef('daily_outfits', id).get());
    },
    async getDailyOutfitById(id) {
      return rowFromDoc(await docRef('daily_outfits', id).get());
    },
    async getDailyOutfits(profileId, start, end) {
      const snap = await collectionRef('daily_outfits').where('profile_id', '==', profileId).get();
      let rows = rowsFromSnapshot(snap).sort((a, b) => String(a.outfit_date || '').localeCompare(String(b.outfit_date || '')));
      if (start && end) {
        rows = rows.filter((r) => r.outfit_date >= start && r.outfit_date <= end);
      }
      return rows;
    },
    async createOrUpdateDailyOutfit(fields) {
      const id = fields.id || `day_${fields.profile_id}_${fields.outfit_date}`;
      await docRef('daily_outfits', id).set(flattenFields({ ...fields, id }), { merge: true });
      return id;
    },
    async updateDailyOutfit(id, fields) {
      await docRef('daily_outfits', id).update(flattenFields(fields));
    },
    async deleteDailyOutfit(id) {
      await docRef('daily_outfits', id).delete();
    },

    // ----- stylist_messages -----
    async getStylistMessages(profileId) {
      const snap = await collectionRef('stylist_messages').where('profile_id', '==', profileId).get();
      return rowsFromSnapshot(snap).sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    },
    async createStylistMessage({ id, profile_id, role, content, outfits_json, missing_items_json, created_at }) {
      await docRef('stylist_messages', id).set({ id, profile_id, role, content, outfits_json, missing_items_json, created_at });
    },
    async updateStylistMessage(id, fields) {
      await docRef('stylist_messages', id).update(flattenFields(fields));
    },
    async deleteStylistMessages(profileId) {
      const snap = await collectionRef('stylist_messages').where('profile_id', '==', profileId).get();
      const batch = firestoreDb().batch();
      for (const doc of snap.docs) batch.delete(doc.ref);
      await batch.commit();
    },

    // ----- tryon_renders -----
    async createTryonRender({ id, profile_id, garment_ids_json, mode, image_path, created_at }) {
      await docRef('tryon_renders', id).set({ id, profile_id, garment_ids_json, mode, image_path, created_at });
    },

    // ----- wear_history -----
    async getWearHistory(profileId) {
      const snap = await collectionRef('wear_history').where('profile_id', '==', profileId).get();
      return rowsFromSnapshot(snap)
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, 30);
    },
    async createWearHistory({ id, profile_id, outfit_date, garment_ids_json, occasion, created_at }) {
      await docRef('wear_history', id).set({ id, profile_id, outfit_date, garment_ids_json, occasion, created_at });
    },
    async deleteLatestWearHistoryForDate(profileId, outfitDate) {
      const snap = await collectionRef('wear_history').where('profile_id', '==', profileId).get();
      const matches = rowsFromSnapshot(snap)
        .filter((r) => r.outfit_date === outfitDate)
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      if (matches[0]?.id) {
        await docRef('wear_history', matches[0].id).delete();
      }
    },

    // ----- capture_sessions -----
    async getCaptureSession(id, userId) {
      const row = rowFromDoc(await docRef('capture_sessions', id).get());
      if (!row || row.user_id !== userId) return null;
      return row;
    },
    async getCaptureSessionByToken(tokenHash) {
      const snap = await collectionRef('capture_sessions').where('token_hash', '==', tokenHash).limit(1).get();
      if (snap.empty) return null;
      const row = rowFromDoc(snap.docs[0]);
      const profile = rowFromDoc(await docRef('profiles', row.profile_id).get());
      if (profile) {
        row.profile_name = profile.name;
        row.profile_styles_json = profile.styles_json;
      }
      return row;
    },
    async createCaptureSession({ id, token_hash, user_id, profile_id, status, connected_at, created_at, expires_at, photo_count }) {
      await docRef('capture_sessions', id).set({
        id, token_hash, user_id, profile_id, status, connected_at, created_at, expires_at, photo_count,
      });
    },
    async updateCaptureSession(id, fields) {
      await docRef('capture_sessions', id).update(flattenFields(fields));
    },
    async expireCaptureSessions() {
      const now = new Date().toISOString();
      const snap = await collectionRef('capture_sessions').where('status', '==', 'active').get();
      const batch = firestoreDb().batch();
      let count = 0;
      for (const doc of snap.docs) {
        const row = rowFromDoc(doc);
        if (row && new Date(row.expires_at).getTime() <= Date.now()) {
          batch.update(doc.ref, { status: 'expired' });
          count += 1;
        }
      }
      if (count > 0) await batch.commit();
      return count;
    },
    async revokeCaptureSession(sessionId) {
      const ref = docRef('capture_sessions', sessionId);
      const row = rowFromDoc(await ref.get());
      if (row && row.status === 'active') await ref.update({ status: 'revoked' });
    },

    close: async () => {
      // Firestore client has no meaningful close for short-lived server process.
      _db = null;
    },
  };
}
