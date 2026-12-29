import { config } from './config.js';
import { getDb } from './db.js';
import { hashToken, randomToken } from './crypto.js';

export const SESSION_COOKIE = 'dayrack_session';

export function createSession(userId, db = getDb()) {
  const token = randomToken(32);
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + config.sessionDays * 24 * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, expires.toISOString(), now.toISOString());
  return { token, expires };
}

export function setSessionCookie(res, token, expires) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    expires,
    path: '/',
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

export function deleteSession(token, db = getDb()) {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

export function getUserFromRequest(req, db = getDb()) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.is_demo, u.created_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(hashToken(token));
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    return null;
  }
  return {
    id: row.id,
    email: row.email,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
  };
}

export function requireAuth(req, res, next) {
  const user = getUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  req.user = user;
  return next();
}

export function requireOwnedProfile(req, res, next) {
  const profileId = req.params.id || req.params.profileId;
  if (!profileId) return res.status(400).json({ error: 'Profile ID is required.' });
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM profiles WHERE id = ? AND user_id = ?')
    .get(profileId, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Profile not found.' });
  }
  req.profileRow = row;
  return next();
}
