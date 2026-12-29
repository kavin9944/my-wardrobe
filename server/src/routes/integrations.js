import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, formatProfile } from '../db.js';
import { requireAuth, requireOwnedProfile } from '../auth.js';
import { decryptSecret, encryptSecret, maskApiKey } from '../crypto.js';
import { getForecastForProfile } from '../services/weather.js';
import { syncCalendarUrl } from '../services/calendar.js';
import { PROVIDER_CATALOG, sanitizeModelName, testProviderKey } from '../services/aiProviders.js';

const router = Router();
router.use(requireAuth);

router.get('/:id/weather', requireOwnedProfile, async (req, res) => {
  const profile = formatProfile(req.profileRow);
  const weather = await getForecastForProfile(profile);
  return res.json({ weather });
});

router.get('/:id/ai', requireOwnedProfile, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT provider, key_hint, model, status, last_tested_at FROM ai_connections WHERE profile_id = ?')
    .all(req.profileRow.id);
  const byProvider = new Map(rows.map((r) => [r.provider, r]));

  const providers = Object.values(PROVIDER_CATALOG).map((meta) => {
    const conn = byProvider.get(meta.id);
    return {
      ...meta,
      connected: Boolean(conn && conn.status === 'connected'),
      keyHint: conn?.key_hint || null,
      model: conn?.model || meta.defaultModel,
      lastTestedAt: conn?.last_tested_at || null,
    };
  });
  return res.json({ providers });
});

router.post('/:id/ai', requireOwnedProfile, (req, res) => {
  const schema = z.object({
    provider: z.enum(['openai', 'gemini', 'openrouter', 'claude']),
    apiKey: z.string().trim().min(8, 'Paste a valid API key.').max(260),
    model: z.string().trim().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid AI key payload.' });
  }
  const { provider, apiKey, model } = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();
  const encrypted = encryptSecret(apiKey);
  const hint = maskApiKey(apiKey);
  const targetModel = sanitizeModelName(provider, model);

  db.prepare(
    `INSERT INTO ai_connections (id, profile_id, provider, api_key_enc, key_hint, model, status, last_tested_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'connected', NULL, ?)
     ON CONFLICT(profile_id, provider) DO UPDATE SET
       api_key_enc = excluded.api_key_enc,
       key_hint = excluded.key_hint,
       model = excluded.model,
       status = 'connected'`
  ).run(`ai_${crypto.randomUUID().slice(0, 12)}`, req.profileRow.id, provider, encrypted, hint, targetModel, now);

  return res.json({ ok: true, provider, keyHint: hint, model: targetModel });
});

router.post('/:id/ai/:provider/test', requireOwnedProfile, async (req, res) => {
  const provider = req.params.provider;
  if (!PROVIDER_CATALOG[provider]) return res.status(400).json({ error: 'Unknown provider.' });
  const db = getDb();
  const row = db
    .prepare('SELECT api_key_enc, model FROM ai_connections WHERE profile_id = ? AND provider = ?')
    .get(req.profileRow.id, provider);
  if (!row) return res.status(404).json({ error: 'Provider is not connected.' });
  const apiKey = decryptSecret(row.api_key_enc);
  if (!apiKey) return res.status(500).json({ error: 'Stored key could not be unlocked.' });

  const result = await testProviderKey(provider, apiKey, row.model);
  if (result.ok) {
    db.prepare('UPDATE ai_connections SET last_tested_at = ?, status = ? WHERE profile_id = ? AND provider = ?').run(
      new Date().toISOString(),
      'connected',
      req.profileRow.id,
      provider
    );
    return res.json({ ok: true, model: result.model });
  }
  return res.status(502).json({ ok: false, error: result.error || 'Provider check failed.' });
});

router.delete('/:id/ai/:provider', requireOwnedProfile, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM ai_connections WHERE profile_id = ? AND provider = ?').run(
    req.profileRow.id,
    req.params.provider
  );
  return res.json({ ok: true });
});

router.post('/:id/calendar', requireOwnedProfile, async (req, res) => {
  const schema = z.object({
    url: z.string().trim().url('Paste your private iCal (.ics) address.'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid calendar link.' });
  }

  try {
    const synced = await syncCalendarUrl(parsed.data.url);
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE profiles SET calendar_url_enc = ?, calendar_last_sync = ?, calendar_events_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(encryptSecret(parsed.data.url), now, JSON.stringify(synced.hints), now, req.profileRow.id);
    return res.json({ ok: true, hints: synced.hints, todayEventsCount: synced.todayEventsCount, lastSync: now });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not sync calendar.' });
  }
});

router.post('/:id/calendar/sync', requireOwnedProfile, async (req, res) => {
  const url = decryptSecret(req.profileRow.calendar_url_enc);
  if (!url) return res.status(400).json({ error: 'No calendar is connected yet.' });
  try {
    const synced = await syncCalendarUrl(url);
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE profiles SET calendar_last_sync = ?, calendar_events_json = ?, updated_at = ? WHERE id = ?'
    ).run(now, JSON.stringify(synced.hints), now, req.profileRow.id);
    return res.json({ ok: true, hints: synced.hints, todayEventsCount: synced.todayEventsCount, lastSync: now });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not refresh calendar.' });
  }
});

router.delete('/:id/calendar', requireOwnedProfile, (req, res) => {
  const db = getDb();
  db.prepare(
    'UPDATE profiles SET calendar_url_enc = NULL, calendar_last_sync = NULL, calendar_events_json = ?, updated_at = ? WHERE id = ?'
  ).run('[]', new Date().toISOString(), req.profileRow.id);
  return res.json({ ok: true });
});

export default router;
