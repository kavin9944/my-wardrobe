import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getStore, formatProfile } from '../store/index.js';
import { verifyFirebaseIdToken } from '../store/firestore.js';
import { hashPassword, randomToken } from '../crypto.js';
import {
  SESSION_COOKIE,
  clearSessionCookie,
  createSession,
  deleteSession,
  getUserFromRequest,
  setSessionCookie,
} from '../auth.js';
import { createRateLimiter } from '../security.js';
import { DEMO_EMAIL, ensureDemoAccount } from '../seed.js';
import { config } from '../config.js';

const router = Router();
const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const phoneLoginSchema = z.object({
  idToken: z.string().min(20, 'Missing Firebase verification token.').max(4096),
  name: z.string().trim().min(1).max(60).optional(),
});

function normalizePhone(raw) {
  return String(raw || '').replace(/[\s\-()]/g, '').trim();
}

function getPublicFirebaseWebConfig() {
  const apiKey = String(process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY || '').trim();
  const authDomain = String(process.env.FIREBASE_WEB_AUTH_DOMAIN || process.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim();
  const projectId = String(process.env.FIREBASE_WEB_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const appId = String(process.env.FIREBASE_WEB_APP_ID || process.env.VITE_FIREBASE_APP_ID || '').trim();
  const configured = Boolean(apiKey && authDomain && projectId && appId);
  return { configured, apiKey, authDomain, projectId, appId };
}

async function getUserProfilesSummary(userId) {
  const store = getStore();
  const rows = await store.getProfiles(userId);
  return rows.map((r) => ({ ...formatProfile(r), pieceCount: r.piece_count }));
}

router.get('/me', async (req, res) => {
  const user = await getUserFromRequest(req);
  if (!user) {
    return res.json({ authenticated: false, user: null, profiles: [] });
  }
  return res.json({
    authenticated: true,
    user,
    profiles: await getUserProfilesSummary(user.id),
  });
});

// Public Firebase Web SDK config (safe to expose; contains no private secrets)
router.get('/firebase-config', (_req, res) => {
  res.json(getPublicFirebaseWebConfig());
});

router.post('/google-login', authLimiter, async (req, res) => {
  const parsed = phoneLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Google sign-in request.' });
  }

  let decoded;
  try {
    decoded = await verifyFirebaseIdToken(parsed.data.idToken);
  } catch {
    return res.status(401).json({
      error: 'Google verification failed or expired. Please try again.',
    });
  }

  const email = String(decoded?.email || '').trim().toLowerCase();
  if (!email || decoded?.email_verified !== true) {
    return res.status(401).json({ error: 'A verified Google email address is required.' });
  }

  const store = getStore();
  let row = await store.getUserByEmail(email);
  let isNewUser = false;

  if (!row) {
    isNewUser = true;
    const now = new Date().toISOString();
    const userId = `usr_${crypto.randomUUID().slice(0, 14)}`;
    await store.createUser({
      id: userId,
      email,
      phone: null,
      password_hash: hashPassword(randomToken(24)),
      is_demo: 0,
      created_at: now,
    });

    const profileId = `prf_${crypto.randomUUID().slice(0, 14)}`;
    const displayName = String(decoded?.name || email.split('@')[0]).trim().slice(0, 60);
    await store.createProfile({
      id: profileId,
      user_id: userId,
      name: displayName,
      wear_type: 'Both',
      styles_json: JSON.stringify(['Smart casual']),
      town: 'Bengaluru',
      latitude: null,
      longitude: null,
      photo_path: null,
      photo_consent: 0,
      avatar_variant: 'wave',
      size_shirt: '',
      size_tshirt: '',
      size_trousers: '',
      size_shoes: '',
      size_jacket: '',
      fit_notes: '',
      morning_alert_time: '07:30',
      morning_alert_enabled: 0,
      calendar_url_enc: null,
      calendar_last_sync: null,
      calendar_events_json: '[]',
      fav_shops: '',
      budget_shirt: null,
      budget_trousers: null,
      budget_shoes: null,
      budget_jacket: null,
      currency: 'INR',
      learned_likes_json: '{}',
      learned_dislikes_json: '{}',
      onboarded: 0,
      created_at: now,
      updated_at: now,
    });

    row = { id: userId, email, phone: null, is_demo: 0, created_at: now };
  }

  const { token, expires } = await createSession(row.id);
  setSessionCookie(res, token, expires);

  return res.json({
    authenticated: true,
    isNewUser,
    user: {
      id: row.id,
      email: row.email,
      phone: row.phone || null,
      isDemo: Boolean(row.is_demo),
      createdAt: row.created_at,
    },
    profiles: await getUserProfilesSummary(row.id),
  });
});

router.post('/phone-login', authLimiter, async (req, res) => {
  const parsed = phoneLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification request.' });
  }

  let decoded;
  try {
    decoded = await verifyFirebaseIdToken(parsed.data.idToken);
  } catch (err) {
    return res.status(401).json({
      error: 'Phone verification failed or expired. Please request a new OTP and try again.',
    });
  }

  const verifiedPhone = normalizePhone(decoded?.phone_number);
  if (!verifiedPhone) {
    return res.status(401).json({ error: 'Verified token does not include a phone number.' });
  }

  const store = getStore();
  let row = await store.getUserByPhone(verifiedPhone);
  let isNewUser = false;

  // Optionally link the existing migrated owner wardrobe to OWNER_PHONE_NUMBER on first OTP login
  if (!row) {
    const ownerPhone = normalizePhone(process.env.OWNER_PHONE_NUMBER);
    const ownerEmail = String(process.env.OWNER_EMAIL || 'kavinadithyaep@gmail.com').trim().toLowerCase();
    if (ownerPhone && verifiedPhone === ownerPhone) {
      const existingOwner = await store.getUserByEmail(ownerEmail);
      if (existingOwner) {
        await store.linkUserPhone(existingOwner.id, verifiedPhone);
        row = { ...existingOwner, phone: verifiedPhone };
      }
    }
  }

  if (!row) {
    isNewUser = true;
    const now = new Date().toISOString();
    const userId = `usr_${crypto.randomUUID().slice(0, 14)}`;
    const digits = verifiedPhone.replace(/\D/g, '') || userId;
    const syntheticEmail = `phone_${digits}@phone.local`;

    await store.createUser({
      id: userId,
      email: syntheticEmail,
      phone: verifiedPhone,
      password_hash: hashPassword(randomToken(24)),
      is_demo: 0,
      created_at: now,
    });

    const profileId = `prf_${crypto.randomUUID().slice(0, 14)}`;
    const displayName = parsed.data.name || `User ${digits.slice(-4)}`;
    await store.createProfile({
      id: profileId,
      user_id: userId,
      name: displayName,
      wear_type: 'Both',
      styles_json: JSON.stringify(['Smart casual']),
      town: 'Bengaluru',
      latitude: null,
      longitude: null,
      photo_path: null,
      photo_consent: 0,
      avatar_variant: 'wave',
      size_shirt: '',
      size_tshirt: '',
      size_trousers: '',
      size_shoes: '',
      size_jacket: '',
      fit_notes: '',
      morning_alert_time: '07:30',
      morning_alert_enabled: 0,
      calendar_url_enc: null,
      calendar_last_sync: null,
      calendar_events_json: '[]',
      fav_shops: '',
      budget_shirt: null,
      budget_trousers: null,
      budget_shoes: null,
      budget_jacket: null,
      currency: 'INR',
      learned_likes_json: '{}',
      learned_dislikes_json: '{}',
      onboarded: 0,
      created_at: now,
      updated_at: now,
    });

    row = { id: userId, email: syntheticEmail, phone: verifiedPhone, is_demo: 0, created_at: now };
  }

  const { token, expires } = await createSession(row.id);
  setSessionCookie(res, token, expires);

  return res.json({
    authenticated: true,
    isNewUser,
    user: {
      id: row.id,
      email: row.email,
      phone: row.phone || verifiedPhone,
      isDemo: Boolean(row.is_demo),
      createdAt: row.created_at,
    },
    profiles: await getUserProfilesSummary(row.id),
  });
});

router.post('/demo', authLimiter, async (req, res) => {
  if (!config.enableDemoAccount) {
    return res.status(403).json({ error: 'Demo workspace is disabled on this server.' });
  }
  const store = getStore();
  const userId = await ensureDemoAccount(store);
  const row = await store.getUserById(userId);
  const { token, expires } = await createSession(userId);
  setSessionCookie(res, token, expires);

  return res.json({
    authenticated: true,
    user: { id: row.id, email: DEMO_EMAIL, isDemo: true, createdAt: row.created_at },
    profiles: await getUserProfilesSummary(userId),
  });
});

router.post('/logout', async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  await deleteSession(token);
  clearSessionCookie(res);
  return res.json({ ok: true });
});

export default router;
