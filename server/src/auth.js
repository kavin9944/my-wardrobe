import { config } from './config.js';
import { getStore } from './store/index.js';
import { hashToken, randomToken } from './crypto.js';

export const SESSION_COOKIE = 'dayrack_session';

export async function createSession(userId) {
  const store = getStore();
  const token = randomToken(32);
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + config.sessionDays * 24 * 60 * 60 * 1000);
  await store.createSession({ token_hash: tokenHash, user_id: userId, expires_at: expires.toISOString(), created_at: now.toISOString() });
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

export async function deleteSession(token) {
  if (!token) return;
  const store = getStore();
  await store.deleteSession(hashToken(token));
}

export async function getUserFromRequest(req) {
  const store = getStore();
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  const row = await store.getUserFromSession(hashToken(token));
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
  };
}

export async function requireAuth(req, res, next) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  req.user = user;
  return next();
}

export async function requireOwnedProfile(req, res, next) {
  const profileId = req.params.id || req.params.profileId;
  if (!profileId) return res.status(400).json({ error: 'Profile ID is required.' });
  const store = getStore();
  const row = await store.getProfile(profileId, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Profile not found.' });
  }
  req.profileRow = row;
  return next();
}
