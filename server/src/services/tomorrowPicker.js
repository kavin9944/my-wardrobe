import { displayFabricLabel, filterPantsForDayRule, filterTopsForDayRule, getDefaultStyleAndFormality, getLocalDateStr, getWeekdayNameForDate, isCasualOutfitDay, isFormalShoe, isJeanFabric, resolveColorHex } from '../../../shared/styles.js';

const NEUTRALS = new Set([
  'white', 'off-white', 'ivory', 'cream', 'beige', 'sand', 'taupe', 'khaki',
  'light grey', 'grey', 'gray', 'silver', 'charcoal', 'black', 'navy',
]);

function rgbFromHex(hex) {
  const clean = String(hex || '#8a8f96').replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lumaFromColor(color) {
  const [r, g, b] = rgbFromHex(resolveColorHex(color));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function pairKey(shirtId, pantId) {
  return [shirtId, pantId].sort().join('|');
}

function scorePair(shirt, pant) {
  let score = 0;
  const sColor = String(shirt.color || '').toLowerCase();
  const pColor = String(pant.color || '').toLowerCase();
  const sLuma = lumaFromColor(sColor);
  const pLuma = lumaFromColor(pColor);
  const contrast = Math.abs(sLuma - pLuma);

  // Classic light-vs-dark wardrobe contrast looks crispest
  if (contrast >= 95) score += 5;
  else if (contrast >= 55) score += 3.5;
  else if (contrast < 24 && sColor === pColor) score -= 2.5;
  else if (contrast < 24) score -= 1;

  // Neutral anchors pair effortlessly
  if (NEUTRALS.has(sColor) || NEUTRALS.has(pColor)) score += 3;
  if (NEUTRALS.has(sColor) && NEUTRALS.has(pColor) && contrast >= 50) score += 1.5;

  // Light pink / peach / sage / beige shirts look great with dark/grey/navy/charcoal/jean pants
  if (/(pink|peach|sage|cream|beige|off-white|ivory|light grey)/.test(sColor) && pLuma < 140) {
    score += 2;
  }

  // Prefer Cotton shirts slightly if any non-cotton shirts exist
  if ((shirt.fabric || '').toLowerCase() === 'cotton') score += 2;

  // Freshness boost: favor less-worn items
  score += Math.max(0, 3 - (shirt.wearCount || 0) * 0.25);
  score += Math.max(0, 3 - (pant.wearCount || 0) * 0.25);

  return score;
}

function defaultTomorrowDateStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return getLocalDateStr(d);
}

function buildPairRationale(shirt, pant, shoe, styleLabel, weekdayName) {
  const sFab = displayFabricLabel(shirt.fabric) || 'Cotton';
  const pFab = displayFabricLabel(pant.fabric) || 'Cotton';
  const shoePart = shoe ? ` and ${shoe.name}` : '';
  const dayPrefix = weekdayName === 'thursday'
    ? 'Thursday casual pairing'
    : weekdayName === 'friday'
      ? 'Friday casual pairing'
      : weekdayName === 'saturday'
        ? 'Saturday casual pairing'
        : styleLabel === 'Casual'
          ? 'Casual pairing'
          : 'Formal pairing';
  return `${dayPrefix}: ${shirt.name} (${sFab}) matched with ${pant.name} (${pFab})${shoePart}.`;
}

function pickMatchingShoe(shoes = [], styleLabel = 'Formal', excludeIds = new Set(), randomize = false, recentShoeIds = []) {
  if (!shoes.length) return null;
  const wantFormal = styleLabel !== 'Casual';
  const matching = shoes.filter((sh) => (wantFormal ? isFormalShoe(sh) : !isFormalShoe(sh)));
  const pool = matching.length > 0 ? matching : shoes;
  if (pool.length === 1) return pool[0];
  // Prefer the least-recently seen matching shoe so casual shoes alternate cleanly
  if (recentShoeIds.length > 0) {
    const scored = pool.map((sh) => {
      const idx = recentShoeIds.lastIndexOf(sh.id);
      return { sh, lastIdx: idx };
    });
    const unseen = scored.filter((s) => s.lastIdx === -1).map((s) => s.sh);
    if (unseen.length > 0) return unseen[0];
    scored.sort((a, b) => a.lastIdx - b.lastIdx);
    return scored[0].sh;
  }
  const fresh = pool.filter((sh) => !excludeIds.has(sh.id));
  const finalPool = fresh.length > 0 ? fresh : pool;
  if (randomize) return finalPool[Math.floor(Math.random() * finalPool.length)];
  return [...finalPool].sort((a, b) => (a.wearCount || 0) - (b.wearCount || 0))[0];
}

function isShirtCat(cat = '') {
  const c = String(cat || '').toLowerCase();
  return c === 'top' || c === 'shirt' || c === 'tshirt';
}

function isPantCat(cat = '') {
  const c = String(cat || '').toLowerCase();
  return c === 'bottom' || c === 'pant' || c === 'trousers';
}

export function pickTomorrowPair({
  garments = [],
  todayIds = [],
  excludePairIds = [],
  recentShoeIds = [],
  randomize = false,
  targetDate = null,
} = {}) {
  const effDate = targetDate || defaultTomorrowDateStr();
  const weekdayName = getWeekdayNameForDate(effDate);
  const isCasualDay = isCasualOutfitDay(effDate);
  // Strictly Clean & ready items only (ignore anything in laundry)
  const clean = garments.filter((g) => g.status === 'clean');

  const allCleanTops = clean.filter((g) => isShirtCat(g.category));
  // Strict day-of-week top rule:
  // - Friday: Friday T-Shirt (Midnight Blue)
  // - Saturday: Saturday T-Shirt (Burgundy)
  // - Sun-Thu: Cotton Shirts only (no T-Shirts)
  const shirts = filterTopsForDayRule(allCleanTops, effDate);

  const allCleanPants = clean.filter((g) => {
    if (!isPantCat(g.category)) return false;
    const fab = (g.fabric || '').toLowerCase();
    return !fab || fab === 'cotton' || fab === 'jean' || fab === 'denim';
  });
  // Strict day-of-week pant rule:
  // - Thu / Fri / Sat: Jean pants (when available)
  // - Sun / Mon / Tue / Wed: Cotton pants only
  const pants = filterPantsForDayRule(allCleanPants, effDate);

  const shoes = clean.filter((g) => String(g.category || '').toLowerCase() === 'shoes');

  const missing = [];
  if (shirts.length === 0) missing.push('Shirt');
  if (pants.length === 0) missing.push('Pant');
  if (missing.length > 0) {
    return {
      shirt: null,
      pant: null,
      shoe: null,
      garmentIds: [],
      styleLabel: 'Formal',
      formality: 3,
      rationale: `Add a clean ${missing.join(' and ')} in Closet to plan tomorrow's outfit.`,
      missing,
    };
  }

  const todaySet = new Set(todayIds.filter(Boolean));
  const excludeSet = new Set(excludePairIds.filter(Boolean));

  const candidates = [];
  for (const shirt of shirts) {
    for (const pant of pants) {
      const key = pairKey(shirt.id, pant.id);
      const isSameAsToday = todaySet.size > 0 && todaySet.has(shirt.id) && todaySet.has(pant.id);
      const isExcluded = excludeSet.size >= 2 && excludeSet.has(shirt.id) && excludeSet.has(pant.id);
      const rule = getDefaultStyleAndFormality('bottom', isJeanFabric(pant.fabric) ? 'Jean' : 'Cotton');
      const score = scorePair(shirt, pant) + (randomize ? Math.random() * 4.5 : 0);
      candidates.push({ shirt, pant, key, isSameAsToday, isExcluded, rule, score });
    }
  }

  // Filter out Today's combo & prefer changing Shirt + Pant + pant color within the day-of-week rule
  let pool = candidates.filter((c) => !c.isSameAsToday && !c.isExcluded);
  if (randomize && excludeSet.size >= 2) {
    const prevPantColors = new Set(
      pants.filter((p) => excludeSet.has(p.id)).map((p) => String(p.color || '').toLowerCase()).filter(Boolean)
    );
    const freshBoth = pool.filter((c) => !excludeSet.has(c.shirt.id) && !excludeSet.has(c.pant.id));
    const freshBothAndColor = freshBoth.filter((c) => !prevPantColors.has(String(c.pant.color || '').toLowerCase()));
    if (freshBothAndColor.length > 0) pool = freshBothAndColor;
    else if (freshBoth.length > 0) pool = freshBoth;
    else {
      const freshPant = pool.filter((c) => !excludeSet.has(c.pant.id));
      if (freshPant.length > 0) pool = freshPant;
    }
  }
  if (pool.length === 0) pool = candidates.filter((c) => !c.isSameAsToday);
  if (pool.length === 0) pool = candidates.filter((c) => !c.isExcluded);
  if (pool.length === 0) pool = candidates;

  pool.sort((a, b) => b.score - a.score);
  const chosen = randomize
    ? pool[Math.floor(Math.random() * Math.min(pool.length, Math.max(3, Math.ceil(pool.length * 0.5))))]
    : pool[0];
  const styleLabel = isCasualDay || isJeanFabric(chosen.pant.fabric) || chosen.shirt.category === 'tshirt' ? 'Casual' : chosen.rule.label;
  const shoe = pickMatchingShoe(shoes, styleLabel, excludeSet, randomize, recentShoeIds);

  return {
    shirt: chosen.shirt,
    pant: chosen.pant,
    shoe,
    garmentIds: [chosen.shirt.id, chosen.pant.id, shoe?.id].filter(Boolean),
    styleLabel,
    formality: styleLabel === 'Casual' ? 1 : chosen.rule.formality,
    rationale: buildPairRationale(chosen.shirt, chosen.pant, shoe, styleLabel, weekdayName),
    missing: [],
  };
}
