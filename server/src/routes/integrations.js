import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getStore, formatProfile } from '../store/index.js';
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

router.get('/:id/ai', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const rows = await store.getStylistMessages(req.profileRow.id); // not used; keep minimal
  void rows;
  // Fetch ai_connections directly via a dedicated query: reuse getAiConnection per provider
  const providers = Object.values(PROVIDER_CATALOG).map(async (meta) => {
    const conn = await store.getAiConnection(req.profileRow.id, meta.id);
    return {
      ...meta,
      connected: Boolean(conn && conn.status === 'connected'),
      keyHint: conn?.key_hint || null,
      model: conn?.model || meta.defaultModel,
      lastTestedAt: conn?.last_tested_at || null,
    };
  });
  return res.json({ providers: await Promise.all(providers) });
});

router.post('/:id/ai', requireOwnedProfile, async (req, res) => {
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
  const store = getStore();
  const now = new Date().toISOString();
  const encrypted = encryptSecret(apiKey);
  const hint = maskApiKey(apiKey);
  const targetModel = sanitizeModelName(provider, model);
  const id = `ai_${req.profileRow.id}_${provider}`;

  await store.createOrUpdateAiConnection({
    id,
    profile_id: req.profileRow.id,
    provider,
    api_key_enc: encrypted,
    key_hint: hint,
    model: targetModel,
    status: 'connected',
    last_tested_at: null,
    created_at: now,
  });

  return res.json({ ok: true, provider, keyHint: hint, model: targetModel });
});

router.post('/:id/ai/:provider/test', requireOwnedProfile, async (req, res) => {
  const provider = req.params.provider;
  if (!PROVIDER_CATALOG[provider]) return res.status(400).json({ error: 'Unknown provider.' });
  const store = getStore();
  const row = await store.getAiConnection(req.profileRow.id, provider);
  if (!row) return res.status(404).json({ error: 'Provider is not connected.' });
  const apiKey = decryptSecret(row.api_key_enc);
  if (!apiKey) return res.status(500).json({ error: 'Stored key could not be unlocked.' });

  const result = await testProviderKey(provider, apiKey, row.model);
  if (result.ok) {
    await store.updateAiConnectionLastTested(req.profileRow.id, provider, 'connected', new Date().toISOString());
    return res.json({ ok: true, model: result.model });
  }
  return res.status(502).json({ ok: false, error: result.error || 'Provider check failed.' });
});

router.delete('/:id/ai/:provider', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  await store.deleteAiConnection(req.profileRow.id, req.params.provider);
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
    const store = getStore();
    const now = new Date().toISOString();
    await store.updateProfile(req.profileRow.id, req.user.id, {
      calendar_url_enc: encryptSecret(parsed.data.url),
      calendar_last_sync: now,
      calendar_events_json: JSON.stringify(synced.hints),
    });
    return res.json({ ok: true, hints: synced.hints, todayEventsCount: synced.todayEventsCount, lastSync: now });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not sync calendar.' });
  }
});

router.post('/:id/calendar/sync', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const url = decryptSecret(req.profileRow.calendar_url_enc);
  if (!url) return res.status(400).json({ error: 'No calendar is connected yet.' });
  try {
    const synced = await syncCalendarUrl(url);
    const now = new Date().toISOString();
    await store.updateProfile(req.profileRow.id, req.user.id, {
      calendar_last_sync: now,
      calendar_events_json: JSON.stringify(synced.hints),
    });
    return res.json({ ok: true, hints: synced.hints, todayEventsCount: synced.todayEventsCount, lastSync: now });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not refresh calendar.' });
  }
});

router.delete('/:id/calendar', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  await store.updateProfile(req.profileRow.id, req.user.id, {
    calendar_url_enc: null,
    calendar_last_sync: null,
    calendar_events_json: '[]',
  });
  return res.json({ ok: true });
});

export default router;
