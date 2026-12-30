import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getStore, formatProfile } from '../store/index.js';
import { hashPassword, hashToken, verifyPassword } from '../crypto.js';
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

const registerSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  name: z.string().trim().min(1, 'Please enter your name.').max(60).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Please enter your password.'),
});

const resetPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  resetKey: z.string().trim().min(1, 'Please enter your reset key.').max(256),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Please enter your current password.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(hashToken(a), 'hex');
  const bufB = Buffer.from(hashToken(b), 'hex');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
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

router.post('/register', authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
  }
  const email = parsed.data.email.toLowerCase();
  const store = getStore();
  const existing = await store.getUserByEmail(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const now = new Date().toISOString();
  const userId = `usr_${crypto.randomUUID().slice(0, 14)}`;
  await store.createUser({ id: userId, email, password_hash: hashPassword(parsed.data.password), is_demo: 0, created_at: now });

  const profileId = `prf_${crypto.randomUUID().slice(0, 14)}`;
  const displayName = parsed.data.name || email.split('@')[0];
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

  const { token, expires } = await createSession(userId);
  setSessionCookie(res, token, expires);

  return res.status(201).json({
    authenticated: true,
    user: { id: userId, email, isDemo: false, createdAt: now },
    profiles: await getUserProfilesSummary(userId),
  });
});

router.post('/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
  }
  const email = parsed.data.email.toLowerCase();
  const store = getStore();
  const row = await store.getUserByEmail(email);
  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    return res.status(401).json({ error: 'Email or password did not match.' });
  }

  const { token, expires } = await createSession(row.id);
  setSessionCookie(res, token, expires);

  return res.json({
    authenticated: true,
    user: { id: row.id, email: row.email, isDemo: Boolean(row.is_demo), createdAt: row.created_at },
    profiles: await getUserProfilesSummary(row.id),
  });
});

router.post('/reset-password', authLimiter, async (req, res) => {
  const configuredKey = String(process.env.ADMIN_RESET_KEY || '').trim();
  if (configuredKey.length < 8) {
    return res.status(503).json({
      error: 'Password reset key is not configured. Set ADMIN_RESET_KEY (8+ characters) in Render → Environment to enable resets.',
    });
  }
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request.' });
  }
  if (!timingSafeMatch(parsed.data.resetKey, configuredKey)) {
    return res.status(403).json({ error: 'Invalid reset key.' });
  }
  const email = parsed.data.email.toLowerCase();
  const store = getStore();
  const row = await store.getUserByEmail(email);
  if (!row) {
    return res.status(404).json({ error: 'No account found with that email.' });
  }
  await store.updateUserPassword(row.id, hashPassword(parsed.data.newPassword));
  const { token, expires } = await createSession(row.id);
  setSessionCookie(res, token, expires);

  return res.json({
    authenticated: true,
    user: { id: row.id, email: row.email, isDemo: Boolean(row.is_demo), createdAt: row.created_at },
    profiles: await getUserProfilesSummary(row.id),
  });
});

router.post('/change-password', authLimiter, async (req, res) => {
  const user = await getUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password data.' });
  }
  const store = getStore();
  const row = await store.getUserById(user.id);
  if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }
  await store.updateUserPassword(user.id, hashPassword(parsed.data.newPassword));
  return res.json({ ok: true });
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
