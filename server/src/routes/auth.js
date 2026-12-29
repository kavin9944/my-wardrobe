import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, formatProfile } from '../db.js';
import { hashPassword, verifyPassword } from '../crypto.js';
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

function getUserProfilesSummary(userId, db) {
  const rows = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM garments g WHERE g.profile_id = p.id) AS piece_count
       FROM profiles p WHERE p.user_id = ? ORDER BY p.created_at ASC`
    )
    .all(userId);
  return rows.map((r) => ({ ...formatProfile(r), pieceCount: r.piece_count }));
}

router.get('/me', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    return res.json({ authenticated: false, user: null, profiles: [] });
  }
  const db = getDb();
  return res.json({
    authenticated: true,
    user,
    profiles: getUserProfilesSummary(user.id, db),
  });
});

router.post('/register', authLimiter, (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
  }
  const email = parsed.data.email.toLowerCase();
  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const now = new Date().toISOString();
  const userId = `usr_${crypto.randomUUID().slice(0, 14)}`;
  db.prepare(
    'INSERT INTO users (id, email, password_hash, is_demo, created_at) VALUES (?, ?, ?, 0, ?)'
  ).run(userId, email, hashPassword(parsed.data.password), now);

  const profileId = `prf_${crypto.randomUUID().slice(0, 14)}`;
  const displayName = parsed.data.name || email.split('@')[0];
  db.prepare(
    `INSERT INTO profiles (id, user_id, name, wear_type, styles_json, town, onboarded, created_at, updated_at)
     VALUES (?, ?, ?, 'Both', '["Smart casual"]', 'Bengaluru', 0, ?, ?)`
  ).run(profileId, userId, displayName, now, now);

  const { token, expires } = createSession(userId, db);
  setSessionCookie(res, token, expires);

  return res.status(201).json({
    authenticated: true,
    user: { id: userId, email, isDemo: false, createdAt: now },
    profiles: getUserProfilesSummary(userId, db),
  });
});

router.post('/login', authLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
  }
  const email = parsed.data.email.toLowerCase();
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    return res.status(401).json({ error: 'Email or password did not match.' });
  }

  const { token, expires } = createSession(row.id, db);
  setSessionCookie(res, token, expires);

  return res.json({
    authenticated: true,
    user: { id: row.id, email: row.email, isDemo: Boolean(row.is_demo), createdAt: row.created_at },
    profiles: getUserProfilesSummary(row.id, db),
  });
});

router.post('/demo', authLimiter, (req, res) => {
  if (!config.enableDemoAccount) {
    return res.status(403).json({ error: 'Demo workspace is disabled on this server.' });
  }
  const db = getDb();
  const userId = ensureDemoAccount(db);
  const row = db.prepare('SELECT id, email, is_demo, created_at FROM users WHERE id = ?').get(userId);
  const { token, expires } = createSession(userId, db);
  setSessionCookie(res, token, expires);

  return res.json({
    authenticated: true,
    user: { id: row.id, email: DEMO_EMAIL, isDemo: true, createdAt: row.created_at },
    profiles: getUserProfilesSummary(userId, db),
  });
});

router.post('/logout', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  deleteSession(token);
  clearSessionCookie(res);
  return res.json({ ok: true });
});

export default router;
