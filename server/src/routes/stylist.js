import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getStore, formatGarment, formatProfile, safeJsonParse } from '../store/index.js';
import { requireAuth, requireOwnedProfile } from '../auth.js';
import { decryptSecret } from '../crypto.js';
import { getForecastForProfile } from '../services/weather.js';
import { buildStylistReply } from '../services/stylistEngine.js';
import { generateProviderAdvice } from '../services/aiProviders.js';

const router = Router();
router.use(requireAuth);

async function hydrateMessages(profileId) {
  const store = getStore();
  const allGarments = (await store.getGarments(profileId)).map(formatGarment);
  const byId = new Map(allGarments.map((g) => [g.id, g]));

  const rows = await store.getStylistMessages(profileId);

  return rows.map((r) => {
    const rawOutfits = safeJsonParse(r.outfits_json, []);
    return {
      id: r.id,
      role: r.role,
      content: r.content,
      missingItems: safeJsonParse(r.missing_items_json, []),
      outfits: rawOutfits.map((o) => ({
        ...o,
        garments: (o.garmentIds || []).map((gid) => byId.get(gid)).filter(Boolean),
      })),
      createdAt: r.created_at,
    };
  });
}

router.get('/:id/stylist', requireOwnedProfile, async (req, res) => {
  return res.json({ messages: await hydrateMessages(req.profileRow.id) });
});

router.post('/:id/stylist', requireOwnedProfile, async (req, res) => {
  const schema = z.object({
    message: z.string().trim().min(1, 'Write a quick styling request first.').max(400),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Message is required.' });
  }

  const store = getStore();
  const profile = formatProfile(req.profileRow);
  const weather = await getForecastForProfile(profile);
  const garments = (await store.getGarments(profile.id)).map(formatGarment);
  const memories = await store.getMemories(profile.id);
  const todayStr = new Date();
  const localToday = `${todayStr.getFullYear()}-${String(todayStr.getMonth() + 1).padStart(2, '0')}-${String(todayStr.getDate()).padStart(2, '0')}`;
  const todayRow = await store.getDailyOutfit(profile.id, localToday);
  const occasions = todayRow ? safeJsonParse(todayRow.occasions_json, []) : [];

  const userMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;
  const t1 = new Date().toISOString();
  await store.createStylistMessage({
    id: userMsgId,
    profile_id: profile.id,
    role: 'user',
    content: parsed.data.message,
    outfits_json: '[]',
    missing_items_json: '[]',
    created_at: t1,
  });

  // Build structured outfit options from user's real closet first
  const localReply = buildStylistReply({
    message: parsed.data.message,
    garments,
    profile,
    weather,
    occasions,
    memories,
  });

  // If user connected an external AI provider key, enrich the stylist prose safely (never sending raw calendar event titles)
  let assistantText = localReply.content;
  let usedProvider = 'built-in';
  const conn = await store.getAiConnectionAny(profile.id);

  if (conn) {
    const apiKey = decryptSecret(conn.api_key_enc);
    if (apiKey) {
      const outfitSummary = localReply.outfits
        .map((o, idx) => {
          const names = o.garmentIds
            .map((gid) => {
              const g = garments.find((item) => item.id === gid);
              if (!g) return null;
              const meta = [
                ...(g.styleTags || []),
                g.fabric ? `fabric:${g.fabric}` : null,
                g.noIron ? 'no-iron' : null,
                `formality ${g.formality}`,
              ].filter(Boolean);
              return `${g.name} [${meta.join(', ')}]`;
            })
            .filter(Boolean)
            .join(' + ');
          return `Option ${idx + 1}: ${names}`;
        })
        .join('; ');
      const splitSummary = weather.day_splits
        ? `Morning 8 AM: ${weather.day_splits.morning?.temp ?? '?'}°C (${weather.day_splits.morning?.rainChance ?? 0}% rain); Afternoon 2 PM: ${weather.day_splits.afternoon?.temp ?? '?'}°C (${weather.day_splits.afternoon?.rainChance ?? 0}% rain); Evening 5-6 PM: ${weather.day_splits.evening?.temp ?? '?'}°C (${weather.day_splits.evening?.rainChance ?? 0}% rain)`
        : weather.summary;
      const remoteText = await generateProviderAdvice({
        provider: conn.provider,
        apiKey,
        model: conn.model,
        systemPrompt:
          'You are My Wardrobe, a calm editorial wardrobe stylist. Write at most two concise, plain sentences explaining why these outfit picks suit the user request, style preferences (including Formal wear when relevant), full-day comfort/fabric breathability, no-iron convenience, and commute weather splits. Mention any missing item gently. No exclamation marks or markdown.',
        userPrompt: `Request: ${parsed.data.message}\nForecast: ${splitSummary}\nHot afternoon: ${weather.hotAfternoon ? 'yes' : 'no'} | Evening commute rain: ${weather.eveningCommuteRain ? 'yes' : 'no'}\nProfile styles: ${profile.styles.join(', ')}\nMemories: ${memories.map((m) => m.note).join('; ') || 'none'}\nSelected options: ${outfitSummary}\nMissing: ${localReply.missingItems.join(', ') || 'none'}`,
      });
      if (remoteText) {
        assistantText = remoteText;
        usedProvider = conn.provider;
      }
    }
  }

  const aiMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;
  const t2 = new Date(Date.now() + 5).toISOString();
  await store.createStylistMessage({
    id: aiMsgId,
    profile_id: profile.id,
    role: 'assistant',
    content: assistantText,
    outfits_json: JSON.stringify(localReply.outfits),
    missing_items_json: JSON.stringify(localReply.missingItems),
    created_at: t2,
  });

  return res.json({
    provider: usedProvider,
    messages: await hydrateMessages(profile.id),
  });
});

router.delete('/:id/stylist', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  await store.deleteStylistMessages(req.profileRow.id);
  return res.json({ messages: [] });
});

export default router;
