import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getStore, formatGarment, formatProfile, safeJsonParse } from '../store/index.js';
import { requireAuth, requireOwnedProfile } from '../auth.js';
import { getForecastForProfile } from '../services/weather.js';
import { generateOutfits, learnFromFeedback } from '../services/stylistEngine.js';
import { pickTomorrowPair } from '../services/tomorrowPicker.js';
import { pickContrastOutfitWithGemini, planCalendarWithGemini, suggestWeatherExtrasWithGemini } from '../services/aiProviders.js';
import { decryptSecret } from '../crypto.js';
import { filterPantsForDayRule, filterTopsForDayRule, getDefaultStyleAndFormality, getLocalDateStr, getWeekdayNameForDate, isCasualOutfitDay, isFormalShoe, isJeanFabric, isSundayHoliday } from '../../../shared/styles.js';

const router = Router();
router.use(requireAuth);

function todayDateStr() {
  return getLocalDateStr(new Date());
}

function resolveClientTodayDateStr(req) {
  const raw = String(req?.headers?.['x-local-date'] || req?.query?.date || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return todayDateStr();
}

function tomorrowDateStr(baseDateStr = null) {
  if (baseDateStr && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)) {
    return addDaysToDateStr(baseDateStr, 1);
  }
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return getLocalDateStr(d);
}

function shoeMatchesDayRule(shoe, pant, dateStr, top) {
  if (!shoe) return false;
  const wantCasual = isCasualOutfitDay(dateStr) || top?.category === 'tshirt' || (pant ? isJeanFabric(pant.fabric) : false);
  return wantCasual ? !isFormalShoe(shoe) : isFormalShoe(shoe);
}

function isTopOrTshirt(cat = '') {
  return ['top', 'shirt', 'tshirt'].includes(String(cat || '').toLowerCase());
}

function topMatchesDayRule(top, allCleanTops, dateStr) {
  if (!top) return false;
  const allowed = filterTopsForDayRule(allCleanTops, dateStr);
  return allowed.some((g) => g.id === top.id);
}

function pantMatchesDayRule(pant, allCleanPants, dateStr) {
  if (!pant) return false;
  const allowed = filterPantsForDayRule(allCleanPants, dateStr);
  return allowed.some((g) => g.id === pant.id);
}

function getWeekdayLabel(isoDate) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()] || 'Tomorrow';
}

function matchShoeForPant(cleanShoes, pant, pinnedIds = [], prevIds = [], forceCasual = false) {
  if (!cleanShoes.length) return null;
  const pinnedSet = new Set(pinnedIds);
  const pinnedShoe = cleanShoes.find((sh) => pinnedSet.has(sh.id));
  if (pinnedShoe) return pinnedShoe;
  const pantIsJean = pant ? isJeanFabric(pant.fabric) : false;
  const wantCasual = forceCasual || pantIsJean;
  const matching = cleanShoes.filter((sh) => (wantCasual ? !isFormalShoe(sh) : isFormalShoe(sh)));
  const pool = matching.length > 0 ? matching : cleanShoes;
  if (pool.length === 1) return pool[0];
  const prevSet = new Set(prevIds);
  const scored = pool.map((sh) => ({ sh, lastIdx: prevIds.lastIndexOf(sh.id) }));
  const unseen = scored.filter((s) => s.lastIdx === -1).map((s) => s.sh);
  if (unseen.length > 0) return unseen[0];
  scored.sort((a, b) => a.lastIdx - b.lastIdx);
  void prevSet;
  return scored[0].sh;
}

function formatTomorrowResponse(row, garmentsMap) {
  const byId = garmentsMap;
  const gIds = safeJsonParse(row.garment_ids_json, []);
  const garments = gIds.map((id) => byId.get(id)).filter(Boolean);
  const shirt = garments.find((g) => isTopOrTshirt(g.category)) || null;
  const pant = garments.find((g) => g.category === 'bottom') || null;
  const shoe = garments.find((g) => g.category === 'shoes') || null;
  const rule = getDefaultStyleAndFormality('bottom', pant?.fabric || 'Cotton');
  const styleLabel = isCasualOutfitDay(row.outfit_date) || shirt?.category === 'tshirt' || isJeanFabric(pant?.fabric) ? 'Casual' : (pant ? rule.label : 'Formal');

  return {
    id: row.id,
    date: row.outfit_date,
    weekday: getWeekdayLabel(row.outfit_date),
    status: row.status,
    shirt,
    pant,
    shoe,
    garments: [shirt, pant, shoe].filter(Boolean),
    garmentIds: [shirt?.id, pant?.id, shoe?.id].filter(Boolean),
    styleLabel,
    rationale: row.rationale,
    missing: safeJsonParse(row.missing_items_json, []),
  };
}

async function ensureTomorrowOutfitRow(profileRow, store, baseTodayStr = null) {
  const todayStr = baseTodayStr || todayDateStr();
  const tDate = tomorrowDateStr(todayStr);
  let existing = await store.getDailyOutfit(profileRow.id, tDate);

  const garments = (await store.getGarments(profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const cleanShoes = garments.filter((g) => g.category === 'shoes' && g.status === 'clean');
  const cleanTops = garments.filter((g) => isTopOrTshirt(g.category) && g.status === 'clean');
  const cleanPants = garments.filter((g) => g.category === 'bottom' && g.status === 'clean');

  // Keep existing locked-in/valid pair ONLY if it obeys the day-of-week top, pant & shoe rules
  if (existing) {
    const ids = safeJsonParse(existing.garment_ids_json, []);
    const shirt = ids.map((id) => byId.get(id)).find((g) => g && isTopOrTshirt(g.category) && g.status === 'clean');
    const pant = ids.map((id) => byId.get(id)).find((g) => g && g.category === 'bottom' && g.status === 'clean');
    const shoe = ids.map((id) => byId.get(id)).find((g) => g && g.category === 'shoes' && g.status === 'clean');
    const wantCasual = isCasualOutfitDay(tDate) || shirt?.category === 'tshirt' || (pant ? isJeanFabric(pant.fabric) : false);
    const hasRuleShoeInCloset = cleanShoes.some((sh) => (wantCasual ? !isFormalShoe(sh) : isFormalShoe(sh)));
    const shoeOk = !hasRuleShoeInCloset || (shoe && shoeMatchesDayRule(shoe, pant, tDate, shirt));
    if (shirt && pant && topMatchesDayRule(shirt, cleanTops, tDate) && pantMatchesDayRule(pant, cleanPants, tDate) && shoeOk) {
      if (!shoe && cleanShoes.length > 0) {
        const matched = matchShoeForPant(cleanShoes, pant, [], [], isCasualOutfitDay(tDate) || shirt?.category === 'tshirt');
        const nextIds = [shirt.id, pant.id, matched.id];
        const nextRat = `${existing.rationale.replace(/\.$/, '')} Paired with ${matched.name}.`;
        await store.updateDailyOutfit(existing.id, { garment_ids_json: JSON.stringify(nextIds), rationale: nextRat, updated_at: new Date().toISOString() });
        return await store.getDailyOutfitById(existing.id);
      }
      return existing;
    }
  }

  const todayRow = await store.getDailyOutfit(profileRow.id, todayStr);
  const todayIds = todayRow ? safeJsonParse(todayRow.garment_ids_json, []) : [];

  const pick = pickTomorrowPair({ garments, todayIds, randomize: false, targetDate: tDate });
  const now = new Date().toISOString();
  const id = `day_${profileRow.id}_${tDate}`;

  if (existing) {
    await store.updateDailyOutfit(existing.id, {
      garment_ids_json: JSON.stringify(pick.garmentIds),
      rationale: pick.rationale,
      missing_items_json: JSON.stringify(pick.missing || []),
      status: 'suggested',
      updated_at: now,
    });
    return await store.getDailyOutfitById(existing.id);
  }

  await store.createOrUpdateDailyOutfit({
    id,
    profile_id: profileRow.id,
    outfit_date: tDate,
    garment_ids_json: JSON.stringify(pick.garmentIds),
    pinned_ids_json: '[]',
    occasions_json: '[]',
    weather_summary: '',
    weather_temp_min: null,
    weather_temp_max: null,
    weather_is_wet: 0,
    rationale: pick.rationale,
    missing_items_json: JSON.stringify(pick.missing || []),
    status: 'suggested',
    created_at: now,
    updated_at: now,
  });

  return await store.getDailyOutfitById(id);
}

function hydrateDailyOutfit(row, garmentsMap) {
  if (!row) return null;
  const byId = garmentsMap;
  const gIds = safeJsonParse(row.garment_ids_json, []);
  const pinnedIds = safeJsonParse(row.pinned_ids_json, []);
  const occasions = safeJsonParse(row.occasions_json, []);
  const missingItems = safeJsonParse(row.missing_items_json, []);

  const garments = gIds.map((id) => byId.get(id)).filter(Boolean);

  return {
    id: row.id,
    date: row.outfit_date,
    garmentIds: garments.map((g) => g.id),
    garments,
    pinnedIds: pinnedIds.filter((id) => garments.some((g) => g.id === id)),
    occasions,
    weather: {
      summary: row.weather_summary,
      tempMin: row.weather_temp_min,
      tempMax: row.weather_temp_max,
      isWet: Boolean(row.weather_is_wet),
    },
    rationale: row.rationale,
    missingItems,
    status: row.status,
    feedback: row.feedback || null,
  };
}

async function ensureTodayOutfit(profileRow, store, overrideDateStr = null) {
  const dateStr = overrideDateStr || todayDateStr();
  let existing = await store.getDailyOutfit(profileRow.id, dateStr);

  const garments = (await store.getGarments(profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));

  // Return existing row only if it contains valid garments, is clean (unless already worn), obeys the day-of-week rules, and attaches matching shoe
  if (existing) {
    const rawSavedIds = safeJsonParse(existing.garment_ids_json, []);
    const savedIds = rawSavedIds.filter((gid) => byId.has(gid));
    const savedItems = savedIds.map((gid) => byId.get(gid)).filter(Boolean);
    const isWorn = existing.status === 'worn';
    const allClean = isWorn || (savedIds.length === rawSavedIds.length && savedItems.every((g) => g.status === 'clean'));
    if (allClean && (savedIds.length > 0 || garments.length === 0)) {
      const hasShoe = savedItems.some((g) => g.category === 'shoes');
      const savedTop = savedItems.find((g) => isTopOrTshirt(g.category));
      const savedPant = savedItems.find((g) => g.category === 'bottom');
      const cleanTopsAll = garments.filter((g) => isTopOrTshirt(g.category) && g.status === 'clean');
      const cleanPantsAll = garments.filter((g) => g.category === 'bottom' && g.status === 'clean');
      const dayRuleOk =
        isWorn ||
        ((!savedTop || topMatchesDayRule(savedTop, cleanTopsAll, dateStr)) &&
          (!savedPant || pantMatchesDayRule(savedPant, cleanPantsAll, dateStr)));
      if (dayRuleOk) {
        const cleanShoes = garments.filter((g) => g.category === 'shoes' && g.status === 'clean');
        if (!isWorn && !hasShoe && savedPant && cleanShoes.length > 0) {
          const matched = matchShoeForPant(cleanShoes, savedPant, [], [], isCasualOutfitDay(dateStr) || savedTop?.category === 'tshirt');
          const nextIds = [...savedIds, matched.id];
          const nextRat = `${String(existing.rationale || '').replace(/\.$/, '')} Paired with ${matched.name}.`;
          await store.updateDailyOutfit(existing.id, { garment_ids_json: JSON.stringify(nextIds), rationale: nextRat, updated_at: new Date().toISOString() });
          return await store.getDailyOutfitById(existing.id);
        }
        return existing;
      }
    }
  }

  const profile = formatProfile(profileRow);
  const weather = await getForecastForProfile(profile);
  const memories = await store.getMemories(profileRow.id);
  const occasions = profile.calendar?.hints || [];

  const picks = generateOutfits({
    garments,
    profile,
    weather,
    occasions,
    memories,
    count: 1,
    targetDate: dateStr,
  });

  const cleanShirts = garments.filter((g) => g.status === 'clean' && ['top', 'shirt'].includes(String(g.category || '').toLowerCase()));
  const cleanPants = garments.filter((g) => g.status === 'clean' && ['bottom', 'pant', 'trousers'].includes(String(g.category || '').toLowerCase()));
  const fallbackMissing = [];
  if (cleanShirts.length === 0) fallbackMissing.push('Shirt');
  if (cleanPants.length === 0) fallbackMissing.push('Pant');

  const pick = picks[0] || {
    garmentIds: [],
    rationale: 'Add a Shirt and Pant in your Closet to get daily outfit picks.',
    missingItems: fallbackMissing,
  };
  const now = new Date().toISOString();
  const id = `day_${profileRow.id}_${dateStr}`;

  if (existing) {
    await store.updateDailyOutfit(existing.id, {
      garment_ids_json: JSON.stringify(pick.garmentIds),
      rationale: pick.rationale,
      missing_items_json: JSON.stringify(pick.missingItems || []),
      weather_summary: weather.summary,
      weather_temp_min: weather.tempMin,
      weather_temp_max: weather.tempMax,
      weather_is_wet: weather.isWet ? 1 : 0,
      status: 'suggested',
      updated_at: now,
    });
    return await store.getDailyOutfitById(existing.id);
  }

  await store.createOrUpdateDailyOutfit({
    id,
    profile_id: profileRow.id,
    outfit_date: dateStr,
    garment_ids_json: JSON.stringify(pick.garmentIds),
    pinned_ids_json: '[]',
    occasions_json: JSON.stringify(occasions),
    weather_summary: weather.summary,
    weather_temp_min: weather.tempMin,
    weather_temp_max: weather.tempMax,
    weather_is_wet: weather.isWet ? 1 : 0,
    rationale: pick.rationale,
    missing_items_json: JSON.stringify(pick.missingItems || []),
    status: 'suggested',
    created_at: now,
    updated_at: now,
  });

  existing = await store.getDailyOutfitById(id);
  return existing;
}

function addDaysToDateStr(dateStr, offsetDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() + offsetDays);
  return getLocalDateStr(d);
}

function formatCalendarDayEntry(dateStr, row, byId, todayStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const dt = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dt.getDay()];
  const shortWeekday = weekday.slice(0, 3);
  const gIds = row ? safeJsonParse(row.garment_ids_json, []).filter((gid) => byId.has(gid)) : [];
  const garments = gIds.map((gid) => byId.get(gid)).filter(Boolean);
  const top = garments.find((g) => isTopOrTshirt(g.category)) || null;
  const pant = garments.find((g) => g.category === 'bottom') || null;
  const shoe = garments.find((g) => g.category === 'shoes') || null;
  const ordered = [top, pant, shoe].filter(Boolean);
  const isCasual = isCasualOutfitDay(dateStr) || top?.category === 'tshirt' || isJeanFabric(pant?.fabric);

  const isHoliday = isSundayHoliday(dateStr);
  return {
    date: dateStr,
    dayNum: dt.getDate(),
    month: dt.getMonth() + 1,
    year: dt.getFullYear(),
    weekday,
    shortWeekday,
    isToday: dateStr === todayStr,
    isPast: dateStr < todayStr,
    isHoliday,
    isCasualDay: !isHoliday && isCasualOutfitDay(dateStr),
    styleLabel: isHoliday
      ? 'Holiday'
      : ordered.length > 0
        ? (isCasual ? 'Casual' : 'Formal')
        : (isCasualOutfitDay(dateStr) ? 'Casual' : 'Formal'),
    status: isHoliday ? 'holiday' : (row && ordered.length > 0 ? row.status : 'empty'),
    top,
    pant,
    shoe,
    garments: ordered,
    garmentIds: ordered.map((g) => g.id),
    rationale: row?.rationale || '',
  };
}

function getDateRangeStrings(startStr, count) {
  const list = [];
  for (let i = 0; i < count; i += 1) list.push(addDaysToDateStr(startStr, i));
  return list;
}

const essentialsCache = new Map();
async function resolveWeatherEssentials(profileRow, store, weather, dateStr) {
  const base = Array.isArray(weather?.essentials) ? weather.essentials : [];
  if (!weather) return base;
  const cacheKey = `${profileRow.id}:${dateStr}:${weather.fetchedAt || weather.summary}`;
  const hit = essentialsCache.get(cacheKey);
  if (hit && Date.now() - hit.ts < 30 * 60 * 1000) return hit.value;

  let result = base;
  try {
    const conn = await store.getAiConnection(profileRow.id, 'gemini');
    if (conn) {
      const apiKey = decryptSecret(conn.api_key_enc);
      if (apiKey) {
        const aiExtras = await suggestWeatherExtrasWithGemini({
          apiKey,
          model: conn.model,
          weather,
          weekday: getWeekdayLabel(dateStr),
        });
        if (Array.isArray(aiExtras)) {
          result = aiExtras;
        }
      }
    }
  } catch {
    // keep deterministic weather essentials fallback
  }
  essentialsCache.set(cacheKey, { ts: Date.now(), value: result });
  return result;
}

router.get('/:id/today', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const todayStr = resolveClientTodayDateStr(req);
  const row = await ensureTodayOutfit(req.profileRow, store, todayStr);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const outfit = hydrateDailyOutfit(row, byId);
  const profile = formatProfile(req.profileRow);
  const weather = await getForecastForProfile(profile);
  const essentials = await resolveWeatherEssentials(req.profileRow, store, weather, row.outfit_date);
  weather.essentials = essentials;
  // Keep live weather summary fresh if today's row exists
  if (weather.summary && weather.summary !== row.weather_summary) {
    await store.updateDailyOutfit(row.id, {
      weather_summary: weather.summary,
      weather_temp_min: weather.tempMin,
      weather_temp_max: weather.tempMax,
      weather_is_wet: weather.isWet ? 1 : 0,
    });
  }
  outfit.weather = {
    summary: weather.summary,
    tempMin: weather.tempMin,
    tempMax: weather.tempMax,
    isWet: weather.isWet,
    live: Boolean(weather.live),
    stale: Boolean(weather.stale),
    source: weather.source || 'open-meteo',
    fetchedAt: weather.fetchedAt || null,
    day_splits: weather.day_splits || null,
    essentials,
    hotAfternoon: Boolean(weather.hotAfternoon),
    tempSwing: Boolean(weather.tempSwing),
    morningRain: Boolean(weather.morningRain),
    eveningCommuteRain: Boolean(weather.eveningCommuteRain),
  };
  return res.json({ outfit, weather });
});

router.get('/:id/calendar/plan', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const todayStr = resolveClientTodayDateStr(req);
  const rawStart = String(req.query.start || todayStr);
  const start = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? rawStart : todayStr;
  const rawDays = Number(req.query.days || 7);
  const count = Number.isFinite(rawDays) ? Math.max(1, Math.min(42, Math.round(rawDays))) : 7;
  const dates = getDateRangeStrings(start, count);
  const end = dates[dates.length - 1];

  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const rows = await store.getDailyOutfits(req.profileRow.id, start, end);
  const rowByDate = new Map(rows.map((r) => [r.outfit_date, r]));
  const aiConn = await store.getAiConnection(req.profileRow.id, 'gemini');

  const days = dates.map((d) => formatCalendarDayEntry(d, rowByDate.get(d) || null, byId, todayStr));
  return res.json({
    start,
    end,
    count,
    aiConnected: Boolean(aiConn),
    aiModel: aiConn?.model || null,
    days,
  });
});

router.post('/:id/calendar/plan/auto-fill', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const schema = z.object({
    start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    days: z.number().int().min(1).max(42).optional(),
    overwriteSaved: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid calendar auto-fill options.' });

  const todayStr = resolveClientTodayDateStr(req);
  const start = parsed.data.start || todayStr;
  const count = parsed.data.days || 7;
  const overwriteSaved = Boolean(parsed.data.overwriteSaved);
  const dates = getDateRangeStrings(start, count);
  const end = dates[dates.length - 1];

  const profile = formatProfile(req.profileRow);
  const weather = await getForecastForProfile(profile);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const cleanGarments = garments.filter((g) => g.status === 'clean');
  const cleanTops = cleanGarments.filter((g) => isTopOrTshirt(g.category));
  const cleanPants = cleanGarments.filter((g) => g.category === 'bottom');
  const cleanShoes = cleanGarments.filter((g) => g.category === 'shoes');

  if (cleanTops.length === 0 || cleanPants.length === 0) {
    return res.status(400).json({ error: 'Add at least one clean Shirt/T-Shirt and Pant in Closet first.' });
  }

  const existingRows = await store.getDailyOutfits(
    req.profileRow.id,
    addDaysToDateStr(start, -1),
    addDaysToDateStr(end, 1)
  );
  const rowByDate = new Map(existingRows.map((r) => [r.outfit_date, r]));

  // Skip past dates and Sunday holidays, and only fill unlocked upcoming days (or overwrite when requested)
  const targetDates = dates.filter((dateStr) => {
    if (dateStr < todayStr) return false;
    if (isSundayHoliday(dateStr)) return false;
    const row = rowByDate.get(dateStr);
    if (!row) return true;
    if (row.status === 'worn') return false;
    if (row.status === 'saved' && !overwriteSaved) return false;
    return true;
  });

  // Batch Gemini plan for up to 7 upcoming target days in one fast call when connected
  let aiPlanMap = {};
  let aiModel = null;
  const conn = await store.getAiConnection(req.profileRow.id, 'gemini');
  if (conn && targetDates.length > 0) {
    const apiKey = decryptSecret(conn.api_key_enc);
    if (apiKey) {
      const geminiDates = targetDates.slice(0, 7);
      const daySpecs = geminiDates.map((d) => {
        const casual = isCasualOutfitDay(d);
        return {
          date: d,
          weekday: getWeekdayLabel(d),
          isCasualDay: casual,
          tops: filterTopsForDayRule(cleanTops, d),
          pants: filterPantsForDayRule(cleanPants, d),
          shoes: cleanShoes.filter((sh) => (casual ? !isFormalShoe(sh) : isFormalShoe(sh))).length > 0
            ? cleanShoes.filter((sh) => (casual ? !isFormalShoe(sh) : isFormalShoe(sh)))
            : cleanShoes,
        };
      });
      aiPlanMap = await planCalendarWithGemini({ apiKey, model: conn.model, daySpecs, weather });
      if (Object.keys(aiPlanMap).length > 0) aiModel = conn.model;
    }
  }

  const now = new Date().toISOString();
  const memories = await store.getMemories(req.profileRow.id);
  let prevDayIds = (() => {
    const beforeRow = rowByDate.get(addDaysToDateStr(start, -1));
    return beforeRow ? safeJsonParse(beforeRow.garment_ids_json, []) : [];
  })();
  const recentShoes = [];
  let filledCount = 0;

  for (const dateStr of dates) {
    const existing = rowByDate.get(dateStr);
    if (!targetDates.includes(dateStr)) {
      if (existing) {
        const eIds = safeJsonParse(existing.garment_ids_json, []);
        prevDayIds = eIds;
        const eShoe = eIds.find((gid) => cleanShoes.some((sh) => sh.id === gid));
        if (eShoe) recentShoes.push(eShoe);
      }
      continue;
    }

    let finalIds = [];
    let finalRationale = '';

    const aiPick = aiPlanMap[dateStr];
    if (aiPick) {
      const pickedTop = byId.get(aiPick.topId);
      const pickedPant = byId.get(aiPick.pantId);
      const forceCasual = isCasualOutfitDay(dateStr) || pickedTop?.category === 'tshirt';
      const pickedShoe =
        (aiPick.shoeId && byId.get(aiPick.shoeId)) ||
        matchShoeForPant(cleanShoes, pickedPant, [], recentShoes.slice(-6), forceCasual);
      finalIds = [pickedTop?.id, pickedPant?.id, pickedShoe?.id].filter(Boolean);
      finalRationale = aiPick.rationale || `${getWeekdayLabel(dateStr)} pairing chosen by Gemini.`;
    } else {
      const pair = pickTomorrowPair({
        garments,
        todayIds: prevDayIds,
        excludePairIds: prevDayIds,
        recentShoeIds: recentShoes.slice(-6),
        randomize: true,
        targetDate: dateStr,
      });
      if (pair.garmentIds.length >= 2) {
        finalIds = pair.garmentIds;
        finalRationale = pair.rationale;
      } else {
        const [fallback] = generateOutfits({
          garments,
          profile,
          weather,
          memories,
          excludeCombos: prevDayIds.length ? [prevDayIds] : [],
          count: 1,
          randomize: true,
          targetDate: dateStr,
        });
        if (fallback) {
          finalIds = fallback.garmentIds;
          finalRationale = fallback.rationale;
        }
      }
    }

    if (finalIds.length === 0) continue;

    if (existing) {
      await store.updateDailyOutfit(existing.id, {
        garment_ids_json: JSON.stringify(finalIds),
        rationale: finalRationale,
        missing_items_json: '[]',
        weather_summary: weather.summary,
        weather_temp_min: weather.tempMin,
        weather_temp_max: weather.tempMax,
        weather_is_wet: weather.isWet ? 1 : 0,
        status: 'suggested',
        updated_at: now,
      });
      rowByDate.set(dateStr, await store.getDailyOutfitById(existing.id));
    } else {
      const id = `day_${req.profileRow.id}_${dateStr}`;
      await store.createOrUpdateDailyOutfit({
        id,
        profile_id: req.profileRow.id,
        outfit_date: dateStr,
        garment_ids_json: JSON.stringify(finalIds),
        pinned_ids_json: '[]',
        occasions_json: '[]',
        weather_summary: weather.summary,
        weather_temp_min: weather.tempMin,
        weather_temp_max: weather.tempMax,
        weather_is_wet: weather.isWet ? 1 : 0,
        rationale: finalRationale,
        missing_items_json: '[]',
        status: 'suggested',
        created_at: now,
        updated_at: now,
      });
      rowByDate.set(dateStr, await store.getDailyOutfitById(id));
    }
    prevDayIds = finalIds;
    const chosenShoeId = finalIds.find((gid) => cleanShoes.some((sh) => sh.id === gid));
    if (chosenShoeId) recentShoes.push(chosenShoeId);
    filledCount += 1;
  }

  const days = dates.map((d) => formatCalendarDayEntry(d, rowByDate.get(d) || null, byId, todayStr));
  return res.json({
    start,
    end,
    count,
    filledCount,
    aiUsed: Object.keys(aiPlanMap).length > 0,
    aiModel,
    days,
  });
});

router.post('/:id/calendar/plan/:date/shuffle', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const dateStr = req.params.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return res.status(400).json({ error: 'Invalid date format (use YYYY-MM-DD).' });
  }
  if (isSundayHoliday(dateStr)) {
    return res.status(400).json({ error: 'Sunday is a relaxed holiday and is skipped automatically.' });
  }
  const todayStr = resolveClientTodayDateStr(req);
  const profile = formatProfile(req.profileRow);
  const weather = await getForecastForProfile(profile);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const existing = await store.getDailyOutfit(req.profileRow.id, dateStr);
  const prevRow = await store.getDailyOutfit(req.profileRow.id, addDaysToDateStr(dateStr, -1));
  const curIds = existing ? safeJsonParse(existing.garment_ids_json, []) : [];
  const prevIds = prevRow ? safeJsonParse(prevRow.garment_ids_json, []) : [];
  const cleanShoes = garments.filter((g) => g.category === 'shoes' && g.status === 'clean');
  const recentShoes = [...prevIds, ...curIds].filter((gid) => cleanShoes.some((sh) => sh.id === gid));

  const pair = pickTomorrowPair({
    garments,
    todayIds: prevIds,
    excludePairIds: curIds,
    recentShoeIds: recentShoes,
    randomize: true,
    targetDate: dateStr,
  });
  if (pair.garmentIds.length < 2) {
    return res.status(400).json({ error: pair.rationale || 'Add clean garments first.' });
  }

  const now = new Date().toISOString();
  if (existing) {
    await store.updateDailyOutfit(existing.id, {
      garment_ids_json: JSON.stringify(pair.garmentIds),
      rationale: pair.rationale,
      missing_items_json: '[]',
      status: 'suggested',
      updated_at: now,
    });
  } else {
    await store.createOrUpdateDailyOutfit({
      id: `day_${req.profileRow.id}_${dateStr}`,
      profile_id: req.profileRow.id,
      outfit_date: dateStr,
      garment_ids_json: JSON.stringify(pair.garmentIds),
      pinned_ids_json: '[]',
      occasions_json: '[]',
      weather_summary: weather.summary,
      weather_temp_min: weather.tempMin,
      weather_temp_max: weather.tempMax,
      weather_is_wet: weather.isWet ? 1 : 0,
      rationale: pair.rationale,
      missing_items_json: '[]',
      status: 'suggested',
      created_at: now,
      updated_at: now,
    });
  }
  const updated = await store.getDailyOutfit(req.profileRow.id, dateStr);
  return res.json({ day: formatCalendarDayEntry(dateStr, updated, byId, todayStr) });
});

router.post('/:id/calendar/plan/:date/save', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const dateStr = req.params.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return res.status(400).json({ error: 'Invalid date format (use YYYY-MM-DD).' });
  }
  if (isSundayHoliday(dateStr)) {
    return res.status(400).json({ error: 'Sunday is a relaxed holiday and cannot be locked.' });
  }
  const todayStr = resolveClientTodayDateStr(req);
  const existing = await store.getDailyOutfit(req.profileRow.id, dateStr);
  if (!existing) {
    return res.status(404).json({ error: 'No outfit planned for this date yet. Shuffle or auto-fill first.' });
  }
  const nextStatus = req.body?.locked === false ? 'suggested' : 'saved';
  await store.updateDailyOutfit(existing.id, { status: nextStatus, updated_at: new Date().toISOString() });
  const updated = await store.getDailyOutfitById(existing.id);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  return res.json({ day: formatCalendarDayEntry(dateStr, updated, byId, todayStr) });
});

router.get('/:id/tomorrow', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const todayStr = resolveClientTodayDateStr(req);
  const row = await ensureTomorrowOutfitRow(req.profileRow, store, todayStr);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const profile = formatProfile(req.profileRow);
  const weather = await getForecastForProfile(profile, { dayOffset: 1 });
  const essentials = await resolveWeatherEssentials(req.profileRow, store, weather, row.outfit_date);
  return res.json({
    tomorrow: {
      ...formatTomorrowResponse(row, byId),
      isHoliday: isSundayHoliday(row.outfit_date),
      essentials,
    },
  });
});

// Short in-memory rolling history per profile so repeated "Another outfit" clicks cycle through the closet
const recentRegenHistory = new Map();
function recordRecentCombo(profileId, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const key = [...ids].sort().join('|');
  const prev = (recentRegenHistory.get(profileId) || []).filter((arr) => [...arr].sort().join('|') !== key);
  const next = [...prev, ids].slice(-6);
  recentRegenHistory.set(profileId, next);
  return next;
}

const recentTomorrowShoes = new Map();
function recordRecentTomorrowShoe(profileId, ids = [], cleanShoes = []) {
  const shoeId = ids.find((id) => cleanShoes.some((sh) => sh.id === id));
  if (!shoeId) return recentTomorrowShoes.get(profileId) || [];
  const next = [...(recentTomorrowShoes.get(profileId) || []), shoeId].slice(-8);
  recentTomorrowShoes.set(profileId, next);
  return next;
}

router.post('/:id/tomorrow/shuffle', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const todayStr = resolveClientTodayDateStr(req);
  const currentRow = await ensureTomorrowOutfitRow(req.profileRow, store, todayStr);
  const currentIds = safeJsonParse(currentRow.garment_ids_json, []);
  const todayRow = await store.getDailyOutfit(req.profileRow.id, todayStr);
  const todayIds = todayRow ? safeJsonParse(todayRow.garment_ids_json, []) : [];
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const cleanShoes = garments.filter((g) => g.category === 'shoes' && g.status === 'clean');
  const recentShoeIds = recordRecentTomorrowShoe(req.profileRow.id, currentIds, cleanShoes);

  const pick = pickTomorrowPair({
    garments,
    todayIds,
    excludePairIds: currentIds,
    recentShoeIds,
    randomize: true,
    targetDate: currentRow.outfit_date,
  });
  recordRecentTomorrowShoe(req.profileRow.id, pick.garmentIds, cleanShoes);

  await store.updateDailyOutfit(currentRow.id, {
    garment_ids_json: JSON.stringify(pick.garmentIds),
    rationale: pick.rationale,
    missing_items_json: JSON.stringify(pick.missing || []),
    status: 'suggested',
    updated_at: new Date().toISOString(),
  });

  const updated = await store.getDailyOutfitById(currentRow.id);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const profile = formatProfile(req.profileRow);
  const weather = await getForecastForProfile(profile, { dayOffset: 1 });
  const essentials = await resolveWeatherEssentials(req.profileRow, store, weather, updated.outfit_date);
  return res.json({
    tomorrow: {
      ...formatTomorrowResponse(updated, byId),
      isHoliday: isSundayHoliday(updated.outfit_date),
      essentials,
    },
  });
});

router.post('/:id/tomorrow/save', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const todayStr = resolveClientTodayDateStr(req);
  const currentRow = await ensureTomorrowOutfitRow(req.profileRow, store, todayStr);
  const requestedIds = Array.isArray(req.body?.garmentIds) ? req.body.garmentIds.filter(Boolean) : [];
  const finalIds = requestedIds.length >= 2 && requestedIds.length <= 3 ? requestedIds : safeJsonParse(currentRow.garment_ids_json, []);
  if (finalIds.length < 2) {
    return res.status(400).json({ error: 'Pick a clean shirt and pant first.' });
  }

  // Ensure selected pieces belong to this profile and are clean
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const rows = finalIds.map((gid) => byId.get(gid)).filter(Boolean);
  if (rows.length !== finalIds.length || rows.some((r) => r.status !== 'clean')) {
    return res.status(400).json({ error: 'All picked pieces must be Clean & ready in your Closet.' });
  }

  await store.updateDailyOutfit(currentRow.id, { garment_ids_json: JSON.stringify(finalIds), status: 'saved', updated_at: new Date().toISOString() });

  const updated = await store.getDailyOutfitById(currentRow.id);
  const garmentsMap = new Map(garments.map((g) => [g.id, g]));
  const profile = formatProfile(req.profileRow);
  const weather = await getForecastForProfile(profile, { dayOffset: 1 });
  const essentials = await resolveWeatherEssentials(req.profileRow, store, weather, updated.outfit_date);
  return res.json({
    tomorrow: {
      ...formatTomorrowResponse(updated, garmentsMap),
      isHoliday: isSundayHoliday(updated.outfit_date),
      essentials,
    },
  });
});

router.post('/:id/today/regenerate', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const todayStr = resolveClientTodayDateStr(req);
  const currentRow = await ensureTodayOutfit(req.profileRow, store, todayStr);
  const profile = formatProfile(req.profileRow);
  const weather = await getForecastForProfile(profile);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const memories = await store.getMemories(req.profileRow.id);
  const prevIds = safeJsonParse(currentRow.garment_ids_json, []);
  const excludeHistory = recordRecentCombo(req.profileRow.id, prevIds);
  const pinnedIds = safeJsonParse(currentRow.pinned_ids_json, []);
  const occasions = safeJsonParse(currentRow.occasions_json, []);

  let pick = null;

  // Use profile's connected Gemini AI key for flattering dressing contrast & fresh Shirt/T-Shirt+Pant rotation when available
  const cleanShirtsAll = garments.filter((g) => g.status === 'clean' && isTopOrTshirt(g.category));
  const cleanShirts = filterTopsForDayRule(cleanShirtsAll, currentRow.outfit_date);
  const cleanPants = garments.filter((g) => g.status === 'clean' && ['bottom', 'pant', 'trousers'].includes(String(g.category || '').toLowerCase()));
  const cleanShoes = garments.filter((g) => g.status === 'clean' && g.category === 'shoes');
  const hasOnlyShirtPantShoes = !garments.some((g) => g.status === 'clean' && g.category === 'outer');
  if (hasOnlyShirtPantShoes && cleanShirts.length > 0 && cleanPants.length > 0) {
    const conn = await store.getAiConnection(req.profileRow.id, 'gemini');
    if (conn) {
      const apiKey = decryptSecret(conn.api_key_enc);
      if (apiKey) {
        const pinnedSet = new Set(pinnedIds);
        const avoidPantColors = cleanPants
          .filter((p) => prevIds.includes(p.id) && !pinnedSet.has(p.id))
          .map((p) => String(p.color || '').toLowerCase())
          .filter(Boolean);
        const aiPants = filterPantsForDayRule(cleanPants, currentRow.outfit_date);
        const aiPick = await pickContrastOutfitWithGemini({
          apiKey,
          model: conn.model,
          shirts: cleanShirts,
          pants: aiPants,
          occasions,
          weather,
          prevIds,
          pinnedIds,
          avoidPantColors,
        });
        if (aiPick) {
          const pickedPant = cleanPants.find((p) => p.id === aiPick.pantId);
          const recentIdsFlat = excludeHistory.flat();
          const pickedTop = cleanShirts.find((t) => t.id === aiPick.shirtId);
          const matchedShoe = matchShoeForPant(
            cleanShoes,
            pickedPant,
            pinnedIds,
            recentIdsFlat.slice(-6),
            isCasualOutfitDay(currentRow.outfit_date) || pickedTop?.category === 'tshirt'
          );
          const baseRat = aiPick.rationale || 'Contrast pairing chosen by Gemini from your clean shirts and pants.';
          pick = {
            garmentIds: [aiPick.shirtId, aiPick.pantId, matchedShoe?.id].filter(Boolean),
            rationale: matchedShoe ? `${baseRat.replace(/\.$/, '')} Paired with ${matchedShoe.name}.` : baseRat,
            missingItems: [],
          };
        }
      }
    }
  }

  if (!pick) {
    const picks = generateOutfits({
      garments,
      profile,
      weather,
      occasions,
      pinnedIds,
      memories,
      excludeCombos: excludeHistory.length > 0 ? excludeHistory : [prevIds],
      count: 1,
      randomize: true,
      targetDate: currentRow.outfit_date,
    });
    pick = picks[0];
  }
  if (!pick) {
    return res.status(400).json({ error: 'Add more pieces in Closet to generate another outfit.' });
  }
  recordRecentCombo(req.profileRow.id, pick.garmentIds);

  await store.updateDailyOutfit(currentRow.id, {
    garment_ids_json: JSON.stringify(pick.garmentIds),
    rationale: pick.rationale,
    missing_items_json: JSON.stringify(pick.missingItems || []),
    weather_summary: weather.summary,
    weather_temp_min: weather.tempMin,
    weather_temp_max: weather.tempMax,
    weather_is_wet: weather.isWet ? 1 : 0,
    status: 'suggested',
    updated_at: new Date().toISOString(),
  });

  const updated = await store.getDailyOutfitById(currentRow.id);
  const outfit = hydrateDailyOutfit(updated, byId);
  const essentials = await resolveWeatherEssentials(req.profileRow, store, weather, updated.outfit_date);
  weather.essentials = essentials;
  outfit.weather = {
    summary: weather.summary,
    tempMin: weather.tempMin,
    tempMax: weather.tempMax,
    isWet: weather.isWet,
    live: Boolean(weather.live),
    stale: Boolean(weather.stale),
    source: weather.source || 'open-meteo',
    fetchedAt: weather.fetchedAt || null,
    day_splits: weather.day_splits || null,
    essentials,
    hotAfternoon: Boolean(weather.hotAfternoon),
    tempSwing: Boolean(weather.tempSwing),
    morningRain: Boolean(weather.morningRain),
    eveningCommuteRain: Boolean(weather.eveningCommuteRain),
  };
  return res.json({ outfit, weather });
});

router.post('/:id/today/pin', requireOwnedProfile, async (req, res) => {
  const schema = z.object({ garmentId: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Garment ID required.' });

  const store = getStore();
  const row = await ensureTodayOutfit(req.profileRow, store, resolveClientTodayDateStr(req));
  const pinned = new Set(safeJsonParse(row.pinned_ids_json, []));
  if (pinned.has(parsed.data.garmentId)) pinned.delete(parsed.data.garmentId);
  else pinned.add(parsed.data.garmentId);

  await store.updateDailyOutfit(row.id, { pinned_ids_json: JSON.stringify(Array.from(pinned)), updated_at: new Date().toISOString() });
  const updated = await store.getDailyOutfitById(row.id);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  return res.json({ outfit: hydrateDailyOutfit(updated, byId) });
});

router.post('/:id/today/occasions', requireOwnedProfile, async (req, res) => {
  const schema = z.object({ occasions: z.array(z.string().trim().max(40)).max(6) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid occasions list.' });

  const store = getStore();
  const row = await ensureTodayOutfit(req.profileRow, store, resolveClientTodayDateStr(req));
  await store.updateDailyOutfit(row.id, { occasions_json: JSON.stringify(parsed.data.occasions), updated_at: new Date().toISOString() });
  const updated = await store.getDailyOutfitById(row.id);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  return res.json({ outfit: hydrateDailyOutfit(updated, byId) });
});

router.post('/:id/today/wear', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const row = await ensureTodayOutfit(req.profileRow, store, resolveClientTodayDateStr(req));
  const now = new Date().toISOString();
  const gIds = safeJsonParse(row.garment_ids_json, []);

  // Optionally accept custom outfit from Stylist chat ("Use this today")
  const overrideIds = Array.isArray(req.body?.garmentIds) ? req.body.garmentIds.filter(Boolean) : null;
  const finalIds = overrideIds && overrideIds.length > 0 ? overrideIds : gIds;
  const rationale = typeof req.body?.rationale === 'string' && req.body.rationale.trim()
    ? req.body.rationale.trim()
    : row.rationale;

  if (row.status !== 'worn' || overrideIds) {
    for (const gid of finalIds) {
      await store.incrementGarmentWear(gid, req.profileRow.id, now);
    }
    await store.createWearHistory({
      id: `wh_${crypto.randomUUID().slice(0, 12)}`,
      profile_id: req.profileRow.id,
      outfit_date: row.outfit_date,
      garment_ids_json: JSON.stringify(finalIds),
      occasion: safeJsonParse(row.occasions_json, []).join(', '),
      created_at: now,
    });
  }

  await store.updateDailyOutfit(row.id, { garment_ids_json: JSON.stringify(finalIds), rationale, status: 'worn', updated_at: now });
  const updated = await store.getDailyOutfitById(row.id);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  return res.json({ outfit: hydrateDailyOutfit(updated, byId) });
});

router.post('/:id/today/undo', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const row = await ensureTodayOutfit(req.profileRow, store, resolveClientTodayDateStr(req));
  if (row.status === 'worn') {
    const wornIds = safeJsonParse(row.garment_ids_json, []);
    for (const gid of wornIds) {
      await store.decrementGarmentWear(gid, req.profileRow.id);
    }
    await store.deleteLatestWearHistoryForDate(req.profileRow.id, row.outfit_date);
  }
  await store.updateDailyOutfit(row.id, { status: 'suggested', updated_at: new Date().toISOString() });
  const updated = await store.getDailyOutfitById(row.id);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(garments.map((g) => [g.id, g]));
  return res.json({ outfit: hydrateDailyOutfit(updated, byId) });
});

router.post('/:id/outfits/feedback', requireOwnedProfile, async (req, res) => {
  const schema = z.object({
    garmentIds: z.array(z.string()).min(1),
    sentiment: z.enum(['like', 'dislike']),
    messageId: z.string().optional(),
    outfitIndex: z.number().int().nonnegative().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid feedback payload.' });

  const store = getStore();
  const profile = formatProfile(req.profileRow);
  const garments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const selected = garments.filter((g) => parsed.data.garmentIds.includes(g.id));
  const nextLearned = learnFromFeedback(profile.learned, selected, parsed.data.sentiment);

  await store.updateProfile(req.profileRow.id, req.user.id, {
    learned_likes_json: JSON.stringify(nextLearned.likes),
    learned_dislikes_json: JSON.stringify(nextLearned.dislikes),
  });

  // Persist feedback marker inside the stylist message outfit card if provided
  if (parsed.data.messageId && parsed.data.outfitIndex !== undefined) {
    const messages = await store.getStylistMessages(req.profileRow.id);
    const msg = messages.find((m) => m.id === parsed.data.messageId);
    if (msg) {
      const list = safeJsonParse(msg.outfits_json, []);
      if (list[parsed.data.outfitIndex]) {
        list[parsed.data.outfitIndex].feedback = parsed.data.sentiment;
        await store.updateStylistMessage(msg.id, { outfits_json: JSON.stringify(list) });
      }
    }
  }

  return res.json({ ok: true, learned: nextLearned });
});

router.post('/:id/tryon', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const profile = formatProfile(req.profileRow);
  if (!profile.photoPath) {
    return res.status(400).json({ code: 'PHOTO_REQUIRED', error: 'Add a photo of yourself first in You.' });
  }
  const garmentIds = Array.isArray(req.body?.garmentIds) ? req.body.garmentIds.filter(Boolean) : [];
  const allRows = (await store.getGarments(profile.id)).map(formatGarment);
  const garments = allRows.filter((g) => garmentIds.includes(g.id));
  const renderId = `try_${crypto.randomUUID().slice(0, 12)}`;
  const conn = await store.getAiConnectionAny(profile.id);
  const mode = conn?.provider === 'openai' ? 'studio_composite_ready' : 'studio_preview';

  await store.createTryonRender({
    id: renderId,
    profile_id: profile.id,
    garment_ids_json: JSON.stringify(garments.map((g) => g.id)),
    mode,
    image_path: profile.photoPath,
    created_at: new Date().toISOString(),
  });

  return res.json({
    tryon: {
      id: renderId,
      mode,
      profilePhoto: profile.photoPath,
      profileName: profile.name,
      garments,
      disclaimer:
        mode === 'studio_composite_ready'
          ? 'Studio preview composed with your connected garments. Fit and drape details may differ.'
          : 'Studio preview composed from your photo and selected pieces. Connect an image-enabled AI key for photoreal draping.',
    },
  });
});

router.get('/:id/history', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const rows = await store.getWearHistory(req.profileRow.id);
  const allGarments = (await store.getGarments(req.profileRow.id)).map(formatGarment);
  const byId = new Map(allGarments.map((g) => [g.id, g]));
  return res.json({
    history: rows.map((r) => ({
      id: r.id,
      date: r.outfit_date,
      occasion: r.occasion,
      garments: safeJsonParse(r.garment_ids_json, []).map((gid) => byId.get(gid)).filter(Boolean),
      createdAt: r.created_at,
    })),
  });
});

export default router;
