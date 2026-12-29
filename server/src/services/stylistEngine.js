// Smart keyless rule-based outfit styling engine & natural language parser.
// Works completely offline with color harmony, weather, occasions, pinning, likes/dislikes, and explicit memories.
import { FORMAL_STYLE, displayFabricLabel, filterPantsForDayRule, filterTopsForDayRule, getLocalDateStr, isCasualOutfitDay, isFormalShoe, isJeanFabric, normalizeStyleTag, resolveColorHex, rgbToLab } from '../../../shared/styles.js';

const COLOR_HARMONY = {
  navy: ['cream', 'white', 'taupe', 'beige', 'sky', 'blue', 'grey', 'gray', 'terracotta', 'orange', 'olive', 'brown', 'indigo', 'black'],
  cream: ['navy', 'indigo', 'olive', 'brown', 'black', 'charcoal', 'terracotta', 'orange', 'taupe', 'blue'],
  white: ['navy', 'indigo', 'black', 'charcoal', 'taupe', 'olive', 'blue', 'brown', 'terracotta', 'sky'],
  black: ['white', 'cream', 'charcoal', 'grey', 'gray', 'olive', 'sky', 'taupe', 'indigo', 'brown'],
  charcoal: ['white', 'cream', 'black', 'sky', 'navy', 'olive', 'taupe', 'brown'],
  grey: ['navy', 'black', 'white', 'cream', 'indigo', 'olive', 'brown', 'terracotta'],
  indigo: ['cream', 'white', 'terracotta', 'orange', 'olive', 'brown', 'navy', 'sky', 'grey', 'taupe'],
  taupe: ['navy', 'white', 'cream', 'olive', 'brown', 'charcoal', 'black', 'sky', 'terracotta'],
  olive: ['cream', 'white', 'navy', 'indigo', 'taupe', 'brown', 'black', 'charcoal'],
  terracotta: ['navy', 'indigo', 'cream', 'white', 'taupe', 'charcoal', 'brown'],
  orange: ['navy', 'indigo', 'cream', 'white', 'taupe', 'charcoal'],
  sky: ['navy', 'indigo', 'taupe', 'charcoal', 'white', 'brown', 'cream'],
  blue: ['cream', 'white', 'taupe', 'navy', 'indigo', 'brown', 'grey'],
  brown: ['cream', 'white', 'navy', 'indigo', 'taupe', 'olive', 'charcoal', 'sky'],
};

const KNOWN_COLORS = [
  'yellow', 'mustard', 'orange', 'coral', 'rust', 'terracotta', 'red', 'crimson', 'pink',
  'dusty rose', 'rose', 'purple', 'lavender', 'violet', 'green', 'sage', 'emerald', 'forest',
  'teal', 'mint', 'olive', 'blue', 'royal blue', 'navy', 'sky', 'indigo', 'brown', 'chocolate',
  'tan', 'camel', 'taupe', 'beige', 'khaki', 'sand', 'cream', 'ivory', 'off-white', 'white',
  'black', 'grey', 'gray', 'silver', 'charcoal', 'burgundy', 'maroon', 'wine',
];

function canonicalHarmonyKey(color = '') {
  const lower = String(color || '').toLowerCase();
  if (COLOR_HARMONY[lower]) return lower;
  for (const key of Object.keys(COLOR_HARMONY)) {
    if (new RegExp(`\\b${key}\\b`).test(lower)) return key;
  }
  if (/maroon|burgundy|wine|crimson|red/.test(lower)) return 'terracotta';
  if (/sage|mint|forest|emerald|green|teal/.test(lower)) return 'olive';
  if (/beige|khaki|sand|camel|tan/.test(lower)) return 'taupe';
  if (/ivory|off-white/.test(lower)) return 'cream';
  if (/silver|gray/.test(lower)) return 'grey';
  if (/chocolate/.test(lower)) return 'brown';
  if (/mustard|gold/.test(lower)) return 'orange';
  return lower;
}

export function extractBannedColors(memories = []) {
  const banned = new Set();
  for (const m of memories) {
    const text = String(m.note || m).toLowerCase();
    const isBan = /\b(never|no|avoid|hate|dont wear|don't wear|skip|stop)\b/.test(text);
    if (!isBan) continue;
    for (const c of KNOWN_COLORS) {
      if (new RegExp(`\\b${c}\\b`).test(text)) banned.add(c);
    }
  }
  return banned;
}

export function extractPreferredColors(memories = []) {
  const preferred = new Set();
  for (const m of memories) {
    const text = String(m.note || m).toLowerCase();
    const isLove = /\b(love|prefer|always|favourite|favorite|like)\b/.test(text);
    if (!isLove) continue;
    for (const c of KNOWN_COLORS) {
      if (new RegExp(`\\b${c}\\b`).test(text)) preferred.add(c);
    }
  }
  return preferred;
}

export function parsePromptIntent(message = '') {
  const lower = String(message || '').toLowerCase();
  const intent = {
    formalityDelta: 0,
    warmthDelta: 0,
    preferTraditional: false,
    preferFormal: false,
    preferRainSafe: false,
    preferNoIron: false,
    preferBreathable: false,
    fullDay: false,
    requestedFabrics: [],
    requestedStyles: [],
    requestedColors: [],
    occasionTags: [],
    styleHint: null,
  };

  if (/\b(relaxed|casual|laid[- ]?back|comfy|cozy|cosy|chill|weekend|street|easy|loose)\b/.test(lower)) {
    intent.formalityDelta -= 1;
    intent.styleHint = 'relaxed';
  }
  if (/\b(formal wear|formalwear|office formal|office formals|business formal|formals|formal|interview|boardroom|corporate|tuxedo|suit|suits|dress shirt|dress shoes)\b/.test(lower)) {
    intent.preferFormal = true;
    intent.formalityDelta = Math.max(intent.formalityDelta + 2, 2);
    intent.requestedStyles.push(FORMAL_STYLE);
    intent.occasionTags.push('Client meeting');
    intent.styleHint = 'formal';
  } else if (/\b(sharp|smart|office|client|meeting|pitch|work|blazer|tailored)\b/.test(lower)) {
    intent.formalityDelta += 1;
    intent.occasionTags.push('Client meeting');
    intent.styleHint = intent.styleHint || 'sharp';
  }
  if (/\b(film|filming|shoot|camera|studio|record|podcast|video)\b/.test(lower)) {
    intent.occasionTags.push('Filming today');
    intent.styleHint = intent.styleHint || 'camera-ready';
  }
  if (/\b(dinner|date|evening|night|bar|party)\b/.test(lower)) {
    intent.formalityDelta += 1;
    intent.occasionTags.push('Evening dinner');
    intent.styleHint = intent.styleHint === 'formal' ? 'formal' : 'evening';
  }
  if (/\b(traditional|festive|wedding|kurta|veshti|ethnic|pooja|diwali|pongal|temple|ceremony)\b/.test(lower)) {
    intent.preferTraditional = true;
    intent.occasionTags.push('Festive event');
    intent.styleHint = 'traditional';
  }
  if (/\b(rain|wet|shower|storm|monsoon|umbrella|evening rain|5\s?pm rain|commute rain)\b/.test(lower)) {
    intent.preferRainSafe = true;
  }
  if (/\b(no[- ]?iron|non[- ]?iron|wrinkle[- ]?free|ready[- ]?to[- ]?wear|running late|quick outfit|no time to iron|easy care)\b/.test(lower)) {
    intent.preferNoIron = true;
    intent.styleHint = intent.styleHint || 'no-iron';
  }
  if (/\b(breathable|hot afternoon|all[- ]?day heat|airy|sweat|humid|cooling|stay cool)\b/.test(lower)) {
    intent.preferBreathable = true;
    intent.warmthDelta -= 1;
    intent.styleHint = intent.styleHint || 'breathable';
  }
  if (/\b(full[- ]?day|all[- ]?day|8[- ]?10 hours|commute)\b/.test(lower)) {
    intent.fullDay = true;
  }
  for (const fab of ['cotton', 'linen', 'denim', 'synthetic', 'wool', 'blend']) {
    if (new RegExp(`\\b${fab}\\b`).test(lower)) intent.requestedFabrics.push(fab);
  }
  if (/\b(cold|chilly|warm|layer|winter|freezing|jacket|sweater|fleece)\b/.test(lower)) {
    intent.warmthDelta += 1;
  }
  if (/\b(hot|heat|summer|light|breezy|linen|breathable|warm weather)\b/.test(lower)) {
    intent.warmthDelta -= 1;
  }
  for (const c of KNOWN_COLORS) {
    if (new RegExp(`\\b${c}\\b`).test(lower)) intent.requestedColors.push(c);
  }
  return intent;
}

function colorLuma(color = '') {
  const hex = resolveColorHex(color).replace('#', '');
  const n = parseInt(hex, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function colorHarmonyScore(colors) {
  let score = 0;
  for (let i = 0; i < colors.length; i += 1) {
    for (let j = i + 1; j < colors.length; j += 1) {
      const a = canonicalHarmonyKey(colors[i]);
      const b = canonicalHarmonyKey(colors[j]);
      if (!a || !b) continue;
      const lA = colorLuma(colors[i]);
      const lB = colorLuma(colors[j]);
      const contrast = Math.abs(lA - lB);
      const hA = parseInt(resolveColorHex(colors[i]).slice(1), 16);
      const hB = parseInt(resolveColorHex(colors[j]).slice(1), 16);
      const labA = rgbToLab((hA >> 16) & 255, (hA >> 8) & 255, hA & 255);
      const labB = rgbToLab((hB >> 16) & 255, (hB >> 8) & 255, hB & 255);
      const sameTone = Math.hypot(labA[1] - labB[1], labA[2] - labB[2]) < 12;

      // Strong dressing contrast taste (light over dark or dark over light)
      if (contrast >= 100) score += 5.5;
      else if (contrast >= 60) score += 3.5;
      else if (contrast < 28 && sameTone) score -= 4.5;
      else if (contrast < 28) score -= 1.5;

      if (a === b && contrast < 40) score -= 1.5;
      else if (COLOR_HARMONY[a]?.includes(b) || COLOR_HARMONY[b]?.includes(a)) score += 2.5;
    }
  }
  return score;
}

function hasFormalPreference(profileStyles = [], occasions = [], intent = null) {
  if (intent?.preferFormal) return true;
  if (intent?.formalityDelta < 0) return false;
  if (profileStyles.some((s) => normalizeStyleTag(s) === FORMAL_STYLE)) return true;
  const joined = occasions.join(' ').toLowerCase();
  return /\b(client|meeting|interview|boardroom|formal|corporate)\b/.test(joined);
}

function targetFormality(occasions = [], intent = null, profileStyles = []) {
  let f = profileStyles.some((s) => normalizeStyleTag(s) === FORMAL_STYLE) ? 3 : 2;
  const joined = occasions.join(' ').toLowerCase();
  if (joined.includes('client') || joined.includes('meeting') || joined.includes('formal') || joined.includes('interview') || joined.includes('boardroom')) {
    f = Math.max(f, joined.includes('formal') || joined.includes('interview') || joined.includes('boardroom') ? 4 : 3);
  }
  if (joined.includes('dinner') || joined.includes('festive')) f = Math.max(f, 3);
  if (joined.includes('filming') && f < 3) f = 2;
  if (joined.includes('workout') || joined.includes('errand')) f = 1;
  if (intent) f += intent.formalityDelta;
  return Math.max(1, Math.min(4, f));
}

function targetWarmth(weather, intent = null) {
  const avg = weather ? ((weather.tempMin ?? 18) + (weather.tempMax ?? 24)) / 2 : 20;
  let w = 2;
  if (avg <= 11) w = 3;
  else if (avg <= 18) w = 2.5;
  else if (avg >= 27) w = 1;
  if (intent) w += intent.warmthDelta;
  return Math.max(1, Math.min(3.5, w));
}

function isWetForecast(weather) {
  return Boolean(weather?.isWet || weather?.morningRain || weather?.eveningCommuteRain);
}

function isHotAfternoonForecast(weather) {
  return Boolean(weather?.hotAfternoon || (weather?.tempMax ?? 0) >= 30);
}

function isShirtCategory(cat = '') {
  const c = String(cat || '').toLowerCase();
  return c === 'top' || c === 'shirt' || c === 'tshirt';
}

function isPantCategory(cat = '') {
  const c = String(cat || '').toLowerCase();
  return c === 'bottom' || c === 'pant' || c === 'trousers';
}

function detectMissingItems(garments, _weather, selected) {
  const missing = [];
  const hasShirt = selected.some((g) => isShirtCategory(g.category) || g.category === 'traditional');
  const hasPant = selected.some((g) => isPantCategory(g.category));
  const anyCleanShirt = garments.some((g) => g.status === 'clean' && (isShirtCategory(g.category) || g.category === 'traditional'));
  const anyCleanPant = garments.some((g) => g.status === 'clean' && isPantCategory(g.category));

  if (!hasShirt && !anyCleanShirt) missing.push('Shirt');
  if (!hasPant && !anyCleanPant) missing.push('Pant');
  return missing;
}

function buildRationale(selected, weather, occasions, intent, accentItem, formalActive = false) {
  const focal = accentItem || selected.find((g) => ['terracotta', 'orange', 'olive', 'royal blue', 'blue', 'sky'].some((c) => g.color.toLowerCase().includes(c))) || selected[0];
  const breathablePiece = selected.find((g) => ['cotton', 'linen'].includes(String(g.fabric || '').toLowerCase()) && ['top', 'bottom', 'traditional'].includes(g.category));
  const noIronPiece = selected.find((g) => g.noIron);
  const rainShoe = selected.find((g) => g.category === 'shoes' && g.rainSafe);

  const morningTemp = weather?.day_splits?.morning?.temp;
  const afternoonTemp = weather?.day_splits?.afternoon?.temp ?? weather?.tempMax;
  const hotNow = isHotAfternoonForecast(weather);
  const eveningRain = Boolean(weather?.eveningCommuteRain);
  const wetNow = isWetForecast(weather);

  // Concrete full-day split-aware rationale when hourly heat/swing/commute rain signals exist
  if (hotNow && eveningRain) {
    const fabPart = breathablePiece ? `breathable ${breathablePiece.fabric.toLowerCase()} ${breathablePiece.subCategory || 'base'}` : 'light breathable base';
    const shoePart = rainShoe ? 'rain-safe shoes' : 'a weather-ready pair of shoes';
    return `Hot afternoon (${afternoonTemp}°C), rain likely during 5 PM commute — ${fabPart} + ${shoePart}.`;
  }
  if (weather?.tempSwing && morningTemp !== undefined && afternoonTemp !== undefined) {
    const fabPart = breathablePiece ? `breathable ${breathablePiece.fabric.toLowerCase()} base` : 'breathable base';
    const suffix = eveningRain ? ' and rain-safe shoes for the evening commute.' : ' with an easy removable layer.';
    return `Cool morning (${morningTemp}°C) warming to ${afternoonTemp}°C — ${fabPart}${suffix}`;
  }
  if (eveningRain && !weather?.morningRain) {
    const shoePart = rainShoe ? 'paired with rain-safe shoes' : 'and keep rain-proof shoes handy';
    const layerPart = focal ? `${focal.color.toLowerCase()} ${focal.subCategory || focal.name.toLowerCase()}` : 'light layers';
    return `Dry morning, rain expected during the 5 PM commute — ${layerPart} ${shoePart}.`;
  }
  if (hotNow && breathablePiece) {
    return `Hot afternoon (${afternoonTemp}°C) — ${breathablePiece.fabric.toLowerCase()} ${breathablePiece.subCategory || breathablePiece.name.toLowerCase()} keeps all-day comfort breathable.`;
  }
  if (intent?.preferNoIron && noIronPiece) {
    const fabNote = noIronPiece.fabric ? ` (${noIronPiece.fabric.toLowerCase()})` : '';
    return `No-iron ready pick: ${noIronPiece.color.toLowerCase()} ${noIronPiece.subCategory || noIronPiece.name.toLowerCase()}${fabNote} goes straight from the rack${wetNow ? ' for a wet commute.' : '.'}`;
  }

  // Shirt + Pant (with optional matching Shoes) outfit: write a crisp contrast-aware rationale
  const soloShirt = selected.find((g) => isShirtCategory(g.category));
  const soloPant = selected.find((g) => isPantCategory(g.category));
  const soloShoe = selected.find((g) => g.category === 'shoes');
  if (soloShirt && soloPant && (selected.length === 2 || (selected.length === 3 && soloShoe))) {
    const contrast = Math.abs(colorLuma(soloShirt.color) - colorLuma(soloPant.color));
    const isCasual = soloShirt.category === 'tshirt' || /\b(jean|jeans|denim)\b/i.test(String(soloPant.fabric || ''));
    const styleWord = isCasual ? 'casual' : 'formal';
    const contrastPhrase =
      contrast >= 95
        ? 'High-contrast'
        : contrast >= 55
          ? 'Balanced contrast'
          : 'Tonal';
    const sFab = displayFabricLabel(soloShirt.fabric) || 'Cotton';
    const pFab = displayFabricLabel(soloPant.fabric) || 'Cotton';
    const shoePart = soloShoe ? ` and ${soloShoe.name}` : '';
    return `${contrastPhrase} ${styleWord} pairing: ${soloShirt.name} (${sFab}) with ${soloPant.name} (${pFab})${shoePart}.`;
  }

  let lead = '';
  if (focal) {
    const colorWord = focal.color.toLowerCase();
    const itemName = focal.subCategory || focal.name.toLowerCase();
    if (intent?.styleHint === 'relaxed') {
      lead = `The ${colorWord} ${itemName} keeps things laid-back with easy layers and comfortable movement`;
    } else if (intent?.styleHint === 'formal' || (formalActive && (focal.styleTags || []).some((t) => normalizeStyleTag(t) === FORMAL_STYLE))) {
      lead = `Pairing the ${colorWord} ${itemName} gives you a tailored formal wear look suited for office meetings and sharp occasions`;
    } else if (intent?.styleHint === 'sharp' || occasions.includes('Client meeting')) {
      lead = `Pairing the ${colorWord} ${itemName} gives a crisp, composed silhouette for meetings`;
    } else if (intent?.styleHint === 'traditional' || occasions.includes('Festive event')) {
      lead = `The ${colorWord} ${itemName} brings a classic festive anchor with balanced neutrals`;
    } else if (occasions.includes('Filming today')) {
      lead = `The ${colorWord} ${itemName} reads cleanly on camera without harsh pattern flicker`;
    } else {
      lead = `The ${colorWord} ${itemName} gives you a sharp, balanced look`;
    }
  }
  if (wetNow) {
    lead += ` on a grey, rainy day.`;
  } else if ((weather?.tempMax ?? 22) <= 14) {
    lead += ` with extra warmth for the cool air.`;
  } else if ((weather?.tempMax ?? 22) >= 28) {
    lead += ` while staying breathable in the heat.`;
  } else {
    lead += ` for mild weather.`;
  }
  if (breathablePiece && !lead.toLowerCase().includes(breathablePiece.fabric.toLowerCase()) && (weather?.tempMax ?? 22) >= 24) {
    lead += ` Breathable ${breathablePiece.fabric.toLowerCase()} keeps it comfortable all day.`;
  }
  return lead;
}

function scoreSingle(item, { targetForm, targetWarm, weather, intent, bannedColors, preferredColors, likes, dislikes, profileStyles, formalActive }) {
  let s = 0;
  const col = String(item.color || '').toLowerCase();
  const fab = String(item.fabric || '').toLowerCase();
  const tags = (item.styleTags || []).map((t) => normalizeStyleTag(t));
  const hotAfternoon = isHotAfternoonForecast(weather) || Boolean(intent?.preferBreathable);
  const wetOrCommuteRain = isWetForecast(weather) || Boolean(intent?.preferRainSafe);

  if (bannedColors.has(col)) s -= 100;
  if (preferredColors.has(col)) s += 4;
  if (intent?.requestedColors?.some((c) => col.includes(c))) s += 6;
  if (intent?.requestedFabrics?.length && intent.requestedFabrics.includes(fab)) s += 5.5;
  if (intent?.preferTraditional && item.category === 'traditional') s += 10;
  if (!intent?.preferTraditional && item.category === 'traditional') s -= 3;
  if (formalActive) {
    if (tags.includes(FORMAL_STYLE)) s += intent?.preferFormal ? 6.5 : 4.5;
    if ((item.formality || 2) >= 3) s += 2.5;
    if (intent?.preferFormal && (item.formality || 2) <= 1) s -= 4;
  }
  // All-day heat & breathability scoring
  if (hotAfternoon && ['top', 'bottom', 'outer'].includes(item.category)) {
    if (fab === 'linen') s += 4.2;
    else if (fab === 'cotton') s += 3.5;
    else if (fab === 'synthetic') s -= 3.8;
    else if (fab === 'denim' && item.category === 'top') s -= 2.4;
    else if (fab === 'wool' && (item.warmth || 2) >= 3) s -= 2.8;
    if ((item.warmth || 2) >= 3) s -= 2.2;
  }
  // Morning/evening commute rain split scoring (even when morning looks dry)
  if (wetOrCommuteRain) {
    if (item.category === 'shoes' && item.rainSafe) s += weather?.eveningCommuteRain ? 5.8 : 4.2;
    else if (item.rainSafe) s += 2.8;
    if (item.color.toLowerCase() === 'white' && item.category === 'shoes') s -= 2.8;
  }
  // No-iron / ready-to-wear preference
  if (intent?.preferNoIron) {
    if (item.noIron) s += 5.2;
    else s -= 1.4;
  }
  s -= Math.abs((item.formality || 2) - targetForm) * 2.2;
  s -= Math.abs((item.warmth || 2) - targetWarm) * 1.6;
  s += (likes?.[col] || 0) * 1.2;
  s -= (dislikes?.[col] || 0) * 1.5;
  for (const tag of tags) {
    if (profileStyles.includes(tag)) s += 1.4;
    if (intent?.requestedStyles?.includes(tag)) s += 3.5;
    const key = tag.toLowerCase();
    s += (likes?.[key] || 0) * 0.9;
    s -= (dislikes?.[key] || 0) * 1.0;
  }
  // Light freshness bonus for less recently worn pieces
  s += Math.max(0, 2 - (item.wearCount || 0) * 0.15);
  return s;
}

export function generateOutfits({
  garments = [],
  profile = {},
  weather = null,
  occasions = [],
  pinnedIds = [],
  memories = [],
  excludeCombos = [],
  intent = null,
  count = 1,
  randomize = false,
  targetDate = null,
}) {
  const cleanGarments = garments.filter((g) => g.status !== 'laundry');
  const pool = cleanGarments.length >= 2 ? cleanGarments : garments;
  if (pool.length === 0) {
    return [];
  }

  const effDate = targetDate || getLocalDateStr();
  const isCasualDay = isCasualOutfitDay(effDate);
  const bannedColors = extractBannedColors(memories);
  const preferredColors = extractPreferredColors(memories);
  const likes = profile.learned?.likes || {};
  const dislikes = profile.learned?.dislikes || {};
  const profileStyles = (profile.styles || []).map(normalizeStyleTag);
  const formalActive = isCasualDay && !intent?.preferFormal ? false : hasFormalPreference(profileStyles, occasions, intent);
  const targetForm = isCasualDay && !intent?.preferFormal ? 1 : targetFormality(occasions, intent, profileStyles);
  const targetWarm = targetWarmth(weather, intent);

  const pinnedSet = new Set(pinnedIds);
  const pinned = pool.filter((g) => pinnedSet.has(g.id));
  const pinnedCats = new Set(pinned.map((g) => g.category));

  const allTops = pool.filter((g) => isShirtCategory(g.category));
  const rawPants = pool.filter((g) => isPantCategory(g.category));
  // Complete day-of-week schedule:
  // - Sun-Wed: Cotton Shirt + Cotton Pant + Formal Shoe (no T-Shirts, no Jeans)
  // - Thursday: Cotton Shirt + Jean Pant + Casual Shoe (no T-Shirts)
  // - Friday: Friday T-Shirt (Midnight Blue) + Jean Pant + Casual Shoe
  // - Saturday: Saturday T-Shirt (Burgundy) + Jean Pant + Casual Shoe
  const dayFilteredTops = filterTopsForDayRule(allTops, effDate);
  const dayFilteredPants = filterPantsForDayRule(rawPants, effDate);

  const byCat = {
    top: dayFilteredTops,
    outer: pool.filter((g) => g.category === 'outer'),
    bottom: dayFilteredPants,
    shoes: pool.filter((g) => g.category === 'shoes'),
    traditional: pool.filter((g) => g.category === 'traditional'),
  };

  const ctx = { targetForm, targetWarm, weather, intent, bannedColors, preferredColors, likes, dislikes, profileStyles, formalActive };
  const rank = (arr) =>
    [...arr].sort((a, b) => {
      const jitter = randomize ? (Math.random() - 0.5) * 2.4 : 0;
      return scoreSingle(b, ctx) - scoreSingle(a, ctx) + jitter;
    });

  const tops = rank(byCat.top);
  const outers = rank(byCat.outer);
  const bottoms = rank(byCat.bottom);
  const shoesList = rank(byCat.shoes);
  const trads = rank(byCat.traditional);

  const needOuter = (weather?.tempMin ?? 20) <= 17 || weather?.tempSwing || weather?.eveningCommuteRain || intent?.warmthDelta > 0 || formalActive || pinnedCats.has('outer');
  const candidates = [];

  if (intent?.preferTraditional && trads.length > 0 && !pinnedCats.has('top')) {
    for (const tr of trads.slice(0, 4)) {
      const picks = [...pinned.filter((p) => p.id !== tr.id), tr];
      if (!pinnedCats.has('bottom') && bottoms[0]) picks.push(bottoms[0]);
      if (!pinnedCats.has('shoes') && shoesList[0]) picks.push(shoesList[0]);
      candidates.push(dedupeById(picks));
    }
  }

  // Always fall back to [null] when an optional category (outer, shoes) or either slot is empty
  // so a Shirt + Pant closet generates complete pairs cleanly without requiring shoes.
  const topChoices = pinnedCats.has('top') || pinnedCats.has('shirt') || pinnedCats.has('tshirt') ? [null] : tops.length > 0 ? tops.slice(0, 12) : [null];
  const outerChoices = pinnedCats.has('outer') ? [null] : needOuter && outers.length > 0 ? outers.slice(0, 4) : [null, ...outers.slice(0, 2)];
  const bottomChoices = pinnedCats.has('bottom') || pinnedCats.has('pant') ? [null] : bottoms.length > 0 ? bottoms.slice(0, 12) : [null];
  const shoeChoices = pinnedCats.has('shoes') ? [null] : shoesList.length > 0 ? shoesList.slice(0, 6) : [null];
  const hasFormalShoes = shoesList.some((sh) => isFormalShoe(sh));
  const hasCasualShoes = shoesList.some((sh) => !isFormalShoe(sh));

  for (const t of topChoices) {
    for (const o of outerChoices) {
      for (const b of bottomChoices) {
        const effPant = b || pinned.find((p) => isPantCategory(p.category));
        const pantIsJean = effPant ? /\b(jean|jeans|denim)\b/i.test(String(effPant.fabric || '')) : false;
        for (const sh of shoeChoices) {
          // Enforce Formal/Casual shoe pairing when matching shoes exist (T-Shirt or Jean -> Casual shoe)
          const topIsTshirt = Boolean((t || pinned.find((p) => isShirtCategory(p.category)))?.category === 'tshirt');
          const effCasual = pantIsJean || topIsTshirt;
          if (sh && (effPant || topIsTshirt)) {
            if (effCasual && hasCasualShoes && isFormalShoe(sh)) continue;
            if (!effCasual && hasFormalShoes && !isFormalShoe(sh)) continue;
          }
          const items = [...pinned];
          if (t) items.push(t);
          if (o && (needOuter || items.length < 3)) items.push(o);
          if (b) items.push(b);
          if (sh && items.length < 4) items.push(sh);
          if (items.length === 0) continue;
          candidates.push(dedupeById(items));
        }
      }
    }
  }

  if (candidates.length === 0) {
    candidates.push(pool.slice(0, 3));
  }

  const isJeanPant = (g) => Boolean(g && isPantCategory(g.category) && isJeanFabric(g.fabric));

  const excludeComboRank = new Map();
  excludeCombos.forEach((ids, idx) => {
    const key = [...ids].sort().join('|');
    excludeComboRank.set(key, idx); // higher idx = more recent
  });
  const distinctBottomColors = new Set(bottoms.map((b) => String(b.color || '').toLowerCase()).filter(Boolean));
  const distinctTopColors = new Set(tops.map((t) => String(t.color || '').toLowerCase()).filter(Boolean));
  const prevUnpinnedBottomIds = new Set();
  const prevUnpinnedTopIds = new Set();
  const prevUnpinnedShoeIds = new Set();
  const prevUnpinnedBottomColors = new Set();
  const prevUnpinnedTopColors = new Set();
  const recentBottomColors = new Set();
  const shoeLastSeenIdx = new Map();
  if (randomize && excludeCombos.length > 0) {
    const lastIds = excludeCombos[excludeCombos.length - 1] || [];
    for (const id of lastIds) {
      const g = pool.find((item) => item.id === id);
      if (!g) continue;
      if (pinnedSet.has(id)) continue;
      const col = String(g.color || '').toLowerCase();
      if (isPantCategory(g.category) && bottoms.length > 1) {
        prevUnpinnedBottomIds.add(id);
        if (col && distinctBottomColors.size > 1) prevUnpinnedBottomColors.add(col);
      }
      if (isShirtCategory(g.category) && tops.length > 1) {
        prevUnpinnedTopIds.add(id);
        if (col && distinctTopColors.size > 1) prevUnpinnedTopColors.add(col);
      }
      if (g.category === 'shoes' && shoesList.length > 1) {
        prevUnpinnedShoeIds.add(id);
      }
    }
    excludeCombos.forEach((ids, idx) => {
      for (const id of ids || []) {
        if (pinnedSet.has(id)) continue;
        const g = pool.find((item) => item.id === id);
        if (!g) continue;
        if (g.category === 'shoes') shoeLastSeenIdx.set(id, idx);
        if (idx < excludeCombos.length - 1 && idx >= excludeCombos.length - 3 && isPantCategory(g.category)) {
          const col = String(g.color || '').toLowerCase();
          if (col && distinctBottomColors.size > 1) recentBottomColors.add(col);
        }
      }
    });
  }

  const scored = candidates
    .map((items) => {
      const key = items.map((g) => g.id).sort().join('|');
      let total = items.reduce((acc, g) => acc + scoreSingle(g, ctx), 0);
      const apparelItems = items.filter((g) => g.category !== 'shoes');
      const harmonyItems = apparelItems.length >= 2 ? apparelItems : items;
      total += colorHarmonyScore(harmonyItems.map((g) => g.color));
      if (excludeComboRank.has(key)) {
        const distFromEnd = excludeCombos.length - 1 - excludeComboRank.get(key);
        total -= distFromEnd === 0 ? 45 : distFromEnd === 1 ? 32 : 22;
      }
      // Match shoes to pant formality cleanly (Cotton -> Formal shoe, Jean -> Casual shoe)
      const candTop = items.find((g) => isShirtCategory(g.category));
      const candPant = items.find((g) => isPantCategory(g.category));
      const candShoe = items.find((g) => g.category === 'shoes');
      const candIsCasual = isJeanPant(candPant) || candTop?.category === 'tshirt';
      if (candPant && candShoe) {
        const shoeFormal = isFormalShoe(candShoe);
        if (candIsCasual && !shoeFormal) total += 6;
        else if (!candIsCasual && shoeFormal) total += 6;
        else total -= 12;
      }
      // Rotate Shirt, Pant (including pant color), and Shoes cleanly within today's day-of-week rule
      for (const item of items) {
        const col = String(item.color || '').toLowerCase();
        if (prevUnpinnedBottomIds.has(item.id)) total -= 20;
        else if (isPantCategory(item.category) && prevUnpinnedBottomColors.has(col)) total -= 16;
        else if (isPantCategory(item.category) && recentBottomColors.has(col)) total -= 7.5;
        if (prevUnpinnedTopIds.has(item.id)) total -= 14;
        else if (isShirtCategory(item.category) && prevUnpinnedTopColors.has(col)) total -= 8;
        if (prevUnpinnedShoeIds.has(item.id)) total -= 10;
        if (item.category === 'shoes' && shoeLastSeenIdx.has(item.id)) {
          const recencyWeight = shoeLastSeenIdx.get(item.id) + 1;
          total -= recencyWeight * 6;
        }
      }
      if (randomize) total += (Math.random() - 0.5) * 6.0;
      // prefer complete 3-to-4 item outfits
      total += Math.min(items.length, 4) * 1.4;
      return { key, items, score: total };
    })
    .sort((a, b) => b.score - a.score);

  const chosen = [];
  const seenKeys = new Set();
  for (const cand of scored) {
    if (seenKeys.has(cand.key)) continue;
    // Encourage variety across multiple returned outfits
    if (chosen.length > 0 && count > 1) {
      const prevIds = new Set(chosen[0].garmentIds);
      const overlap = cand.items.filter((g) => prevIds.has(g.id)).length;
      if (overlap >= cand.items.length && scored.length > chosen.length + 2) continue;
    }
    seenKeys.add(cand.key);
    const missingItems = detectMissingItems(garments, weather, cand.items);
    const accent = cand.items.find((g) => g.category === 'outer' || g.category === 'traditional') || cand.items[0];
    chosen.push({
      id: `outfit_${chosen.length + 1}_${cand.items.map((g) => g.id.slice(0, 4)).join('')}`,
      garmentIds: cand.items.map((g) => g.id),
      garments: cand.items,
      rationale: buildRationale(cand.items, weather, occasions, intent, accent, formalActive),
      missingItems,
    });
    if (chosen.length >= count) break;
  }

  return chosen;
}

function dedupeById(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    if (!it || seen.has(it.id)) continue;
    seen.add(it.id);
    out.push(it);
  }
  return out;
}

export function buildStylistReply({ message, garments, profile, weather, occasions, memories }) {
  const intent = parsePromptIntent(message);
  const effectiveOccasions = Array.from(new Set([...occasions, ...intent.occasionTags]));
  const outfits = generateOutfits({
    garments,
    profile,
    weather,
    occasions: effectiveOccasions,
    memories,
    intent,
    count: 2,
    randomize: true,
  });

  const missingUnion = Array.from(new Set(outfits.flatMap((o) => o.missingItems || [])));
  const banned = Array.from(extractBannedColors(memories));

  let lead = "Let's tune today's look to fit what you asked for.";
  if (intent.styleHint === 'relaxed') {
    lead = "Let's keep it laid-back with soft layers and an easy fit.";
  } else if (intent.styleHint === 'formal') {
    lead = 'Here are formal wear pairings pulled from your closet with structured layers and clean tailoring.';
  } else if (intent.styleHint === 'no-iron') {
    lead = 'Here are quick no-iron picks ready straight off the rack.';
  } else if (intent.styleHint === 'breathable') {
    lead = 'Here are breathable, full-day pairings built to stay comfortable through warm afternoons.';
  } else if (intent.styleHint === 'sharp') {
    lead = "Let's sharpen the silhouette with clean structure and calm neutrals.";
  } else if (intent.styleHint === 'traditional') {
    lead = "Here are traditional-leaning pairings drawn from what you own.";
  } else if (intent.styleHint === 'camera-ready') {
    lead = "Solid tones and low-contrast layers read best on camera — here are two options.";
  } else if (intent.styleHint === 'evening') {
    lead = "A slightly deeper palette lifts this cleanly into the evening.";
  }

  if (weather?.eveningCommuteRain) {
    lead += ' Rain is expected for the 5 PM commute, so rain-safe shoes are prioritized.';
  } else if (weather?.isWet || intent.preferRainSafe) {
    lead += " You'll want some warmth and rain-safe footwear for the wet weather too.";
  } else if ((weather?.tempMax ?? 22) <= 13) {
    lead += " I kept a warmer layer in both sets for the temperature.";
  }
  if (intent.preferNoIron && intent.styleHint !== 'no-iron') {
    lead += ' Prioritized no-iron pieces so you can dress quickly.';
  }
  if (intent.requestedFabrics?.length) {
    lead += ` Focused on ${intent.requestedFabrics.join(', ')} where available.`;
  }
  if (banned.length > 0) {
    lead += ` Skipping ${banned.join(', ')} as you asked me to remember.`;
  }
  if (missingUnion.length > 0) {
    lead += ` You are missing: ${missingUnion.join(', ')}.`;
  }

  return {
    content: lead,
    outfits: outfits.map((o) => ({
      garmentIds: o.garmentIds,
      rationale: o.rationale,
      missingItems: o.missingItems,
      feedback: null,
    })),
    missingItems: missingUnion,
  };
}

export function learnFromFeedback(profileLearned = { likes: {}, dislikes: {} }, garments = [], sentiment = 'like') {
  const likes = { ...(profileLearned.likes || {}) };
  const dislikes = { ...(profileLearned.dislikes || {}) };
  const target = sentiment === 'like' ? likes : dislikes;

  for (const g of garments) {
    const col = String(g.color || '').toLowerCase();
    if (col) target[col] = (target[col] || 0) + 1;
    for (const tag of g.styleTags || []) {
      const t = normalizeStyleTag(tag).toLowerCase();
      if (t) target[t] = (target[t] || 0) + 1;
    }
  }
  return { likes, dislikes };
}

export function formatLearnedSummary(learned = { likes: {}, dislikes: {} }) {
  const topLikes = Object.entries(learned.likes || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k]) => k);
  const topDislikes = Object.entries(learned.dislikes || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k);

  const lines = [];
  if (topLikes.length > 0) lines.push(`You seem to like ${topLikes.join(', ')}.`);
  if (topDislikes.length > 0) lines.push(`You tend to skip ${topDislikes.join(', ')}.`);
  return lines;
}

export function computeWardrobeGaps(garments = [], shopping = {}, profile = {}) {
  const counts = garments.reduce((acc, g) => {
    acc[g.category] = (acc[g.category] || 0) + 1;
    return acc;
  }, {});
  const isFormalItem = (g) => {
    const tags = Array.isArray(g.styleTags) ? g.styleTags.map(normalizeStyleTag) : [];
    return tags.includes(FORMAL_STYLE) || (g.formality || 0) >= 3;
  };
  const wantsFormal = Array.isArray(profile?.styles)
    && profile.styles.some((s) => normalizeStyleTag(s) === FORMAL_STYLE);

  const hasRainShoes = garments.some((g) => g.category === 'shoes' && g.rainSafe);
  const gaps = [];

  if (wantsFormal) {
    const hasFormalOuter = garments.some((g) => g.category === 'outer' && isFormalItem(g));
    const hasFormalTop = garments.some((g) => g.category === 'top' && isFormalItem(g));
    const hasFormalBottom = garments.some((g) => g.category === 'bottom' && isFormalItem(g));
    const hasFormalShoes = garments.some((g) => g.category === 'shoes' && isFormalItem(g));

    if (!hasFormalOuter) {
      gaps.push({
        item: 'Tailored blazer or formal jacket',
        category: 'outer',
        reason: 'Anchors your Formal wear rotation for interviews, pitches, and office days.',
        budget: shopping.budgetJacket || null,
      });
    }
    if (!hasFormalTop) {
      gaps.push({
        item: 'Crisp formal dress shirt',
        category: 'top',
        reason: 'Pairs cleanly under blazers or with tailored trousers for Formal wear days.',
        budget: shopping.budgetShirt || null,
      });
    }
    if (!hasFormalBottom) {
      gaps.push({
        item: 'Tailored formal trousers',
        category: 'bottom',
        reason: 'Completes structured Formal wear outfits beyond casual denim.',
        budget: shopping.budgetTrousers || null,
      });
    }
    if (!hasFormalShoes) {
      gaps.push({
        item: 'Polished dress shoes (Oxford or Derby)',
        category: 'shoes',
        reason: 'Elevates formal trousers and suiting where casual sneakers fall short.',
        budget: shopping.budgetShoes || null,
      });
    }
  }

  if (!hasRainShoes) {
    gaps.push({
      item: 'Rain-proof leather boots or sneakers',
      category: 'shoes',
      reason: 'Covers wet forecasts without soaking canvas or white leather.',
      budget: shopping.budgetShoes || null,
    });
  }
  if ((counts.outer || 0) < 2 && !gaps.some((g) => g.category === 'outer')) {
    gaps.push({
      item: 'Mid-weight neutral overshirt or jacket',
      category: 'outer',
      reason: 'Adds easy layering between indoor rooms and evening drops.',
      budget: shopping.budgetJacket || null,
    });
  }
  if ((counts.bottom || 0) < 3 && !gaps.some((g) => g.category === 'bottom')) {
    gaps.push({
      item: 'Tailored dark neutral trousers',
      category: 'bottom',
      reason: 'Bridges smart casual shirts with formal meetings.',
      budget: shopping.budgetTrousers || null,
    });
  }
  if ((counts.top || 0) < 4 && !gaps.some((g) => g.category === 'top')) {
    gaps.push({
      item: 'Breathable crisp button-down or merino knit',
      category: 'top',
      reason: 'Unlocks more weekly combinations without repeating silhouettes.',
      budget: shopping.budgetShirt || null,
    });
  }
  return gaps;
}
