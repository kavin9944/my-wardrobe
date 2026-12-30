// Single source of truth for Dayrack style tags, validation, search, and auto-tagging.
// Imported by both server/ (Node 24) and web/ (Vite @shared alias).

export const STYLE_OPTIONS = [
  'Smart casual',
  'Streetwear',
  'Classic',
  'Minimal',
  'Sporty',
  'Bohemian',
  'Glamorous',
  'Traditional',
  'Formal wear',
];

export const DEFAULT_STYLE = 'Smart casual';
export const FORMAL_STYLE = 'Formal wear';

// Rich named color palette shared across backend search/AI sanitization, local canvas detection, and UI swatches.
export const COLOR_SWATCHES = [
  { name: 'navy', label: 'Navy', hex: '#1b2e44', rgb: [27, 46, 68] },
  { name: 'midnight blue', label: 'Midnight blue', hex: '#17253a', rgb: [23, 37, 58] },
  { name: 'indigo', label: 'Indigo', hex: '#2e4a7d', rgb: [46, 74, 125] },
  { name: 'royal blue', label: 'Royal blue', hex: '#2855a6', rgb: [40, 85, 166] },
  { name: 'blue', label: 'Blue', hex: '#2f65a7', rgb: [47, 101, 167] },
  { name: 'denim blue', label: 'Denim blue', hex: '#496d94', rgb: [73, 109, 148] },
  { name: 'sky blue', label: 'Sky blue', hex: '#8eb4d4', rgb: [142, 180, 212] },
  { name: 'light blue', label: 'Light blue', hex: '#a9c7de', rgb: [169, 199, 222] },
  { name: 'teal', label: 'Teal', hex: '#2f6f73', rgb: [47, 111, 115] },
  { name: 'mint green', label: 'Mint green', hex: '#a9d6bd', rgb: [169, 214, 189] },
  { name: 'sage green', label: 'Sage green', hex: '#9aab94', rgb: [154, 171, 148] },
  { name: 'olive', label: 'Olive', hex: '#6c7755', rgb: [108, 119, 85] },
  { name: 'forest green', label: 'Forest green', hex: '#2a5239', rgb: [42, 82, 57] },
  { name: 'emerald', label: 'Emerald', hex: '#267355', rgb: [38, 115, 85] },
  { name: 'green', label: 'Green', hex: '#3d6e4c', rgb: [61, 110, 76] },
  { name: 'cream', label: 'Cream', hex: '#efe5d0', rgb: [239, 229, 208] },
  { name: 'off-white', label: 'Off-white', hex: '#f0ede5', rgb: [240, 237, 229] },
  { name: 'ivory', label: 'Ivory', hex: '#f4eedc', rgb: [244, 238, 220] },
  { name: 'white', label: 'White', hex: '#f8f8f6', rgb: [248, 248, 246] },
  { name: 'beige', label: 'Beige', hex: '#d8c8b0', rgb: [216, 200, 176] },
  { name: 'khaki', label: 'Khaki', hex: '#b9a680', rgb: [185, 166, 128] },
  { name: 'sand', label: 'Sand', hex: '#cbb89d', rgb: [203, 184, 157] },
  { name: 'taupe', label: 'Taupe', hex: '#b3a390', rgb: [179, 163, 144] },
  { name: 'tan', label: 'Tan', hex: '#b6895b', rgb: [182, 137, 91] },
  { name: 'camel', label: 'Camel', hex: '#ba9060', rgb: [186, 144, 96] },
  { name: 'peach', label: 'Peach', hex: '#f0c0a2', rgb: [240, 192, 162] },
  { name: 'brown', label: 'Brown', hex: '#6c4530', rgb: [108, 69, 48] },
  { name: 'chocolate', label: 'Chocolate', hex: '#4b3022', rgb: [75, 48, 34] },
  { name: 'black', label: 'Black', hex: '#1f2328', rgb: [31, 35, 40] },
  { name: 'charcoal', label: 'Charcoal', hex: '#41464d', rgb: [65, 70, 77] },
  { name: 'grey', label: 'Grey', hex: '#8f9399', rgb: [143, 147, 153] },
  { name: 'light grey', label: 'Light grey', hex: '#c8ccd0', rgb: [200, 204, 208] },
  { name: 'silver', label: 'Silver', hex: '#bfc4cb', rgb: [191, 196, 203] },
  { name: 'terracotta', label: 'Terracotta', hex: '#c46442', rgb: [196, 100, 66] },
  { name: 'rust', label: 'Rust', hex: '#9f472c', rgb: [159, 71, 44] },
  { name: 'orange', label: 'Orange', hex: '#d0743f', rgb: [208, 116, 63] },
  { name: 'coral', label: 'Coral', hex: '#d97262', rgb: [217, 114, 98] },
  { name: 'mustard', label: 'Mustard', hex: '#c99a2e', rgb: [201, 154, 46] },
  { name: 'yellow', label: 'Yellow', hex: '#d8b64c', rgb: [216, 182, 76] },
  { name: 'red', label: 'Red', hex: '#a62c32', rgb: [166, 44, 50] },
  { name: 'crimson', label: 'Crimson', hex: '#8d1f2d', rgb: [141, 31, 45] },
  { name: 'maroon', label: 'Maroon', hex: '#6b212a', rgb: [107, 33, 42] },
  { name: 'burgundy', label: 'Burgundy', hex: '#6e2639', rgb: [110, 38, 57] },
  { name: 'dusty rose', label: 'Dusty rose', hex: '#c9929a', rgb: [201, 146, 154] },
  { name: 'light pink', label: 'Light pink', hex: '#f0cdd6', rgb: [240, 205, 214] },
  { name: 'pink', label: 'Pink', hex: '#d993a8', rgb: [217, 147, 168] },
  { name: 'lavender', label: 'Lavender', hex: '#a99ec2', rgb: [169, 158, 194] },
  { name: 'purple', label: 'Purple', hex: '#6b4f7a', rgb: [107, 79, 122] },
];

export const COMMON_COLORS = COLOR_SWATCHES.map((c) => c.label);

const COLOR_HEX_BY_NAME = new Map(COLOR_SWATCHES.map((c) => [c.name, c.hex]));
COLOR_HEX_BY_NAME.set('sky', '#8eb4d4');
COLOR_HEX_BY_NAME.set('gray', '#8f9399');
COLOR_HEX_BY_NAME.set('light gray', '#c8ccd0');
COLOR_HEX_BY_NAME.set('mint', '#a9d6bd');
COLOR_HEX_BY_NAME.set('wine', '#6e2639');
COLOR_HEX_BY_NAME.set('gold', '#c99a2e');
COLOR_HEX_BY_NAME.set('rose', '#c9929a');

// CIE L*a*b* conversion (D65 illuminant) and CIEDE2000 perceptual color distance
export function rgbToLab(r, g, b) {
  const toLinear = (c) => {
    const v = Math.max(0, Math.min(255, c)) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const rl = toLinear(r);
  const gl = toLinear(g);
  const bl = toLinear(b);

  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750;
  const z = (rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041) / 1.08883;

  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE2000(lab1, lab2) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Math.pow(Cbar, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + 6103515625))); // 25^7

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);

  const hue = (ap, b) => {
    if (ap === 0 && b === 0) return 0;
    const h = Math.atan2(b, ap) * deg;
    return h >= 0 ? h : h + 360;
  };
  const h1p = hue(a1p, b1);
  const h2p = hue(a2p, b2);

  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);

  const Lpbar = (L1 + L2) / 2;
  const Cpbar = (C1p + C2p) / 2;
  let hpbar = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hpbar = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hpbar = (h1p + h2p + 360) / 2;
    else hpbar = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((hpbar - 30) * rad) +
    0.24 * Math.cos(2 * hpbar * rad) +
    0.32 * Math.cos((3 * hpbar + 6) * rad) -
    0.2 * Math.cos((4 * hpbar - 63) * rad);

  const dTheta = 30 * Math.exp(-Math.pow((hpbar - 275) / 25, 2));
  const Cpbar7 = Math.pow(Cpbar, 7);
  const RC = 2 * Math.sqrt(Cpbar7 / (Cpbar7 + 6103515625));
  const Lpm50sq = Math.pow(Lpbar - 50, 2);
  const SL = 1 + (0.015 * Lpm50sq) / Math.sqrt(20 + Lpm50sq);
  const SC = 1 + 0.045 * Cpbar;
  const SH = 1 + 0.015 * Cpbar * T;
  const RT = -Math.sin(2 * dTheta * rad) * RC;

  const tL = dLp / SL;
  const tC = dCp / SC;
  const tH = dHp / SH;
  return Math.sqrt(Math.max(0, tL * tL + tC * tC + tH * tH + RT * tC * tH));
}

const SWATCHES_WITH_LAB = COLOR_SWATCHES.map((c) => ({
  ...c,
  lab: rgbToLab(c.rgb[0], c.rgb[1], c.rgb[2]),
  chroma: (() => {
    const [, a, b] = rgbToLab(c.rgb[0], c.rgb[1], c.rgb[2]);
    return Math.sqrt(a * a + b * b);
  })(),
}));

export function nearestColorFromLab(lab) {
  const chroma = Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]);
  let best = SWATCHES_WITH_LAB[0];
  let bestDist = Infinity;
  for (const c of SWATCHES_WITH_LAB) {
    let dist = deltaE2000(lab, c.lab);
    // Avoid snapping subtly tinted light/pastel garments (cream, peach, beige, sage, light pink) into flat Grey/Light grey
    if ((c.name === 'grey' || c.name === 'light grey' || c.name === 'silver') && chroma >= 5.5) {
      dist += 4.5;
    }
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return best.name;
}

export function nearestPerceptualColor(r, g, b) {
  return nearestColorFromLab(rgbToLab(r, g, b));
}

export function normalizeColorName(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .slice(0, 30);
}

export function resolveColorHex(raw) {
  const lower = normalizeColorName(raw).replace(/-/g, ' ');
  if (!lower) return '#8a8f96';
  if (COLOR_HEX_BY_NAME.has(lower)) return COLOR_HEX_BY_NAME.get(lower);
  const exactHyphen = normalizeColorName(raw);
  if (COLOR_HEX_BY_NAME.has(exactHyphen)) return COLOR_HEX_BY_NAME.get(exactHyphen);
  // Longest matching token inside descriptive names (e.g. "dark forest green", "muted burgundy")
  let bestHex = null;
  let bestLen = 0;
  for (const [name, hex] of COLOR_HEX_BY_NAME.entries()) {
    if (name.length > bestLen && new RegExp(`\\b${name}\\b`).test(lower)) {
      bestHex = hex;
      bestLen = name.length;
    }
  }
  return bestHex || '#8a8f96';
}

export const SIMPLE_CATEGORY_OPTIONS = [
  { value: 'top', label: 'Shirt' },
  { value: 'tshirt', label: 'T-Shirt' },
  { value: 'bottom', label: 'Pant' },
  { value: 'shoes', label: 'Shoes' },
];

export const SIMPLE_FABRIC_OPTIONS = ['Cotton', 'Jean'];
export const SIMPLE_SHOE_STYLE_OPTIONS = ['Formal', 'Casual'];
export const TSHIRT_DAY_OPTIONS = [
  { value: '', label: 'Any day' },
  { value: 'friday', label: 'Friday only' },
  { value: 'saturday', label: 'Saturday only' },
];

export const FABRIC_OPTIONS = [
  'Cotton',
  'Jean',
  'Linen',
  'Denim',
  'Synthetic',
  'Wool',
  'Blend',
];

const FABRIC_CANONICAL_BY_LOWER = new Map(FABRIC_OPTIONS.map((f) => [f.toLowerCase(), f]));

const FABRIC_ALIASES = {
  poly: 'Synthetic',
  polyester: 'Synthetic',
  nylon: 'Synthetic',
  fleece: 'Synthetic',
  acrylic: 'Synthetic',
  elastane: 'Synthetic',
  spandex: 'Synthetic',
  jean: 'Jean',
  jeans: 'Jean',
  selvedge: 'Jean',
  denim: 'Denim',
  chambray: 'Cotton',
  oxford: 'Cotton',
  twill: 'Cotton',
  corduroy: 'Cotton',
  jersey: 'Cotton',
  merino: 'Wool',
  cashmere: 'Wool',
  tweed: 'Wool',
  silk: 'Blend',
  viscose: 'Blend',
  rayon: 'Blend',
  'cotton blend': 'Blend',
  'wool blend': 'Blend',
};

export function normalizeSimpleCategory(raw) {
  const lower = String(raw || '').toLowerCase().replace(/[-\s]/g, '');
  if (lower === 'bottom' || lower === 'pant' || lower === 'trousers') return 'bottom';
  if (lower === 'shoes' || lower === 'shoe') return 'shoes';
  if (lower === 'tshirt' || lower === 'tee') return 'tshirt';
  return 'top';
}

export function isFormalShoe(garment) {
  if (!garment) return false;
  const tags = (garment.styleTags || []).map((t) => normalizeStyleTag(t));
  if (tags.includes(FORMAL_STYLE)) return true;
  if (tags.some((t) => t === 'Smart casual' || t === 'Sporty' || t === 'Streetwear') && (garment.formality ?? 2) <= 1) {
    return false;
  }
  return (garment.formality ?? 2) >= 2;
}

export function displayShoeStyle(garment) {
  return isFormalShoe(garment) ? 'Formal' : 'Casual';
}

export function displayCategoryLabel(raw) {
  const lower = String(raw || '').toLowerCase();
  if (lower === 'bottom') return 'Pant';
  if (lower === 'top') return 'Shirt';
  if (lower === 'tshirt') return 'T-Shirt';
  if (lower === 'outer') return 'Outer';
  if (lower === 'shoes') return 'Shoes';
  if (lower === 'traditional') return 'Traditional';
  if (lower === 'accessory') return 'Accessory';
  return 'Shirt';
}

export function displayWearDayLabel(subCategory) {
  const d = String(subCategory || '').toLowerCase().trim();
  if (d === 'friday') return 'Friday only';
  if (d === 'saturday') return 'Saturday only';
  return '';
}

export function isJeanFabric(raw) {
  return /\b(jean|jeans|denim)\b/i.test(String(raw || ''));
}

// Local YYYY-MM-DD matching the wall-clock weekday displayed in the UI
export function getLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDayOfWeekFromDateStr(dateStr) {
  if (!dateStr) return new Date().getDay();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr));
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getDay();
  }
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? new Date().getDay() : parsed.getDay();
}

// Day-of-week outfit rules:
// - Thursday (4): Casual Jean Day -> Cotton Shirt + Jean pants + Casual shoes
// - Friday (5): Casual T-Shirt Day -> Friday T-Shirt (e.g., Midnight Blue) + Jean pants + Casual shoes
// - Saturday (6): Casual T-Shirt Day -> Saturday T-Shirt (e.g., Burgundy) + Jean pants + Casual shoes
// - Sun/Mon/Tue/Wed (0,1,2,3): Formal Days -> Cotton Shirt + Cotton pants + Formal shoe
export function isThursdayCasualDay(dateOrStr = new Date()) {
  const dow = dateOrStr instanceof Date ? dateOrStr.getDay() : getDayOfWeekFromDateStr(dateOrStr);
  return dow === 4;
}

export function isCasualOutfitDay(dateOrStr = new Date()) {
  const dow = dateOrStr instanceof Date ? dateOrStr.getDay() : getDayOfWeekFromDateStr(dateOrStr);
  return dow === 4 || dow === 5 || dow === 6;
}

export function getWeekdayNameForDate(dateOrStr = new Date()) {
  const dow = dateOrStr instanceof Date ? dateOrStr.getDay() : getDayOfWeekFromDateStr(dateOrStr);
  return ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][dow] || '';
}

export function isSundayHoliday(dateOrStr = new Date()) {
  const dow = dateOrStr instanceof Date ? dateOrStr.getDay() : getDayOfWeekFromDateStr(dateOrStr);
  return dow === 0;
}

export function getTshirtAssignedDay(garment) {
  if (!garment || String(garment.category || '').toLowerCase() !== 'tshirt') return '';
  const sub = String(garment.subCategory || garment.sub_category || '').toLowerCase().trim();
  if (sub === 'friday' || sub === 'saturday') return sub;
  const hay = `${garment.name || ''} ${garment.color || ''} ${garment.notes || ''}`.toLowerCase();
  if (hay.includes('friday')) return 'friday';
  if (hay.includes('saturday')) return 'saturday';
  if (/\b(navy|midnight blue|midnight)\b/.test(hay)) return 'friday';
  if (/\b(burgundy|maroon|wine)\b/.test(hay)) return 'saturday';
  return '';
}

export function filterTopsForDayRule(tops = [], dateOrStr = new Date()) {
  if (!Array.isArray(tops) || tops.length === 0) return [];
  const weekday = getWeekdayNameForDate(dateOrStr);
  const shirts = tops.filter((g) => ['top', 'shirt'].includes(String(g.category || '').toLowerCase()));
  const tshirts = tops.filter((g) => String(g.category || '').toLowerCase() === 'tshirt');

  if (weekday === 'friday' || weekday === 'saturday') {
    const daySpecificTshirts = tshirts.filter((g) => getTshirtAssignedDay(g) === weekday);
    if (daySpecificTshirts.length > 0) return daySpecificTshirts;
    const unassignedTshirts = tshirts.filter((g) => !getTshirtAssignedDay(g));
    if (unassignedTshirts.length > 0) return unassignedTshirts;
  }

  // On Sun-Thu (or if no matching T-Shirt exists), exclude T-Shirts completely and prefer Cotton shirts
  const cottonShirts = shirts.filter((g) => String(g.fabric || '').toLowerCase() === 'cotton');
  if (cottonShirts.length > 0) return cottonShirts;
  if (shirts.length > 0) return shirts;
  return tops;
}

export function filterPantsForDayRule(pants = [], dateOrStr = new Date()) {
  if (!Array.isArray(pants) || pants.length === 0) return [];
  const dow = dateOrStr instanceof Date ? dateOrStr.getDay() : getDayOfWeekFromDateStr(dateOrStr);
  const jeanPants = pants.filter((p) => isJeanFabric(p.fabric));
  const cottonPants = pants.filter((p) => !isJeanFabric(p.fabric));
  // Thursday (4) & Friday (5): Jean pants only (when available)
  if (dow === 4 || dow === 5) {
    return jeanPants.length > 0 ? jeanPants : pants;
  }
  // Saturday (6): any clean Pant (Jean or Cotton) pairs with Burgundy Polo T-Shirt + Casual Shoe
  if (dow === 6) {
    return pants;
  }
  // Sun/Mon/Tue/Wed (0,1,2,3): Cotton pants only (exclude Jean pants)
  return cottonPants.length > 0 ? cottonPants : pants;
}

export function displayFabricLabel(raw) {
  if (!raw) return '';
  const lower = String(raw).toLowerCase();
  if (lower === 'denim' || lower === 'jean' || lower === 'jeans') return 'Jean';
  return String(raw);
}

export function normalizeSimpleFabric(raw) {
  const lower = String(raw || '').toLowerCase();
  if (lower === 'jean' || lower === 'jeans' || lower === 'denim' || lower === 'selvedge') return 'Jean';
  if (lower === 'cotton') return 'Cotton';
  return '';
}

// Minimal default rule:
// - Shoes -> explicit Formal or Casual style
// - T-Shirt -> Casual (formality 1)
// - Jean pants -> Casual (formality 1)
// - Everything else (shirts & cotton pants) -> Formal (formality 3)
export function getDefaultStyleAndFormality(category, fabricOrStyle) {
  const cat = String(category || '').toLowerCase();
  if (cat === 'tshirt') {
    return { label: 'Casual', formality: 1, styleTags: ['Smart casual'] };
  }
  if (cat === 'shoes') {
    const isCasual = String(fabricOrStyle || '').toLowerCase() === 'casual';
    return isCasual
      ? { label: 'Casual', formality: 1, styleTags: ['Smart casual'] }
      : { label: 'Formal', formality: 3, styleTags: [FORMAL_STYLE] };
  }
  const isJeanPant =
    cat === 'bottom' &&
    /\b(jean|jeans|denim)\b/i.test(String(fabricOrStyle || ''));
  if (isJeanPant) {
    return {
      label: 'Casual',
      formality: 1,
      styleTags: ['Smart casual'],
    };
  }
  return {
    label: 'Formal',
    formality: 3,
    styleTags: [FORMAL_STYLE],
  };
}

export function normalizeFabric(raw) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned.toLowerCase() === 'none' || cleaned.toLowerCase() === 'all') return null;
  const lower = cleaned.toLowerCase();
  if (FABRIC_CANONICAL_BY_LOWER.has(lower)) return FABRIC_CANONICAL_BY_LOWER.get(lower);
  if (FABRIC_ALIASES[lower]) return FABRIC_ALIASES[lower];
  return cleaned;
}

export function isValidFabric(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return true;
  return FABRIC_OPTIONS.includes(normalizeFabric(raw));
}

const CANONICAL_BY_LOWER = new Map(STYLE_OPTIONS.map((s) => [s.toLowerCase(), s]));

const STYLE_ALIASES = {
  formal: FORMAL_STYLE,
  formals: FORMAL_STYLE,
  formalwear: FORMAL_STYLE,
  'formal wear': FORMAL_STYLE,
  'office formal': FORMAL_STYLE,
  'office formals': FORMAL_STYLE,
  'business formal': FORMAL_STYLE,
  'corporate wear': FORMAL_STYLE,
  suit: FORMAL_STYLE,
  suiting: FORMAL_STYLE,
  'smart-casual': 'Smart casual',
};

export function normalizeStyleTag(raw) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (CANONICAL_BY_LOWER.has(lower)) return CANONICAL_BY_LOWER.get(lower);
  if (STYLE_ALIASES[lower]) return STYLE_ALIASES[lower];
  return cleaned;
}

export function isValidStyleTag(raw) {
  return STYLE_OPTIONS.includes(normalizeStyleTag(raw));
}

export function normalizeStyleList(list, fallback = []) {
  if (!Array.isArray(list)) return fallback;
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const norm = normalizeStyleTag(item);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out.length > 0 ? out : fallback;
}

const FORMAL_GARMENT_REGEX =
  /\b(formal|formals|suit|suits|blazer|blazers|tuxedo|waistcoat|dress shirt|formal shirt|oxford shirt|dress trouser|formal trouser|pleated trouser|tailored trouser|slacks|derby|oxfords?|brogues?|monk strap|dress shoe|dress shoes|tie|cravat|cufflink|boardroom|office|corporate|business)\b/i;

const FORMAL_STRICT_REGEX =
  /\b(suit|tuxedo|blazer|waistcoat|dress shirt|formal shirt|formal trouser|dress trouser|derby|oxfords?|brogues?|monk strap|dress shoe|tie|formal)\b/i;

export function inferGarmentMetadata(text = '', fallbackStyleTags = [DEFAULT_STYLE]) {
  const lower = String(text || '').toLowerCase();
  const category =
    /\b(jacket|coat|blazer|overshirt|hoodie|tuxedo|waistcoat|cardigan|parka)\b/.test(lower)
      ? 'outer'
      : /\b(jean|denim|pant|trouser|chino|slack|short|skirt)\b/.test(lower)
        ? 'bottom'
        : /\b(shoe|boot|sneaker|loafer|derby|oxford|brogue|monk|heel|sandal|flat)\b/.test(lower)
          ? 'shoes'
          : /\b(kurta|saree|veshti|dhoti|lehenga|sherwani)\b/.test(lower)
            ? 'traditional'
            : /\b(bag|tote|belt|watch|scarf|tie|cufflink|hat|cap)\b/.test(lower)
              ? 'accessory'
              : 'top';

  const isFormal = FORMAL_GARMENT_REGEX.test(lower);
  const isStrictlyFormal = FORMAL_STRICT_REGEX.test(lower);
  const styleSet = new Set(normalizeStyleList(fallbackStyleTags, [DEFAULT_STYLE]));
  let formality = 2;

  if (isFormal) {
    styleSet.add(FORMAL_STYLE);
    if (isStrictlyFormal) {
      styleSet.add('Classic');
      formality = /\b(suit|tuxedo|blazer|waistcoat|formal\s+.*\b(shirt|trouser|pant)|dress\s+.*\b(shirt|trouser|shoe)|derby|oxford|brogue)\b/.test(lower)
        ? 4
        : 3;
    } else {
      formality = 3;
    }
  } else if (/\b(hoodie|sweatshirt|jogger|sneaker|fleece|tee|t-shirt|gym)\b/.test(lower)) {
    formality = 1;
  } else if (/\b(kurta|veshti|sherwani|saree|lehenga)\b/.test(lower)) {
    styleSet.add('Traditional');
    formality = 4;
  }

  let fabric = null;
  if (/\b(linen)\b/.test(lower)) fabric = 'Linen';
  else if (/\b(denim|jeans?|selvedge)\b/.test(lower)) fabric = 'Denim';
  else if (/\b(poly|polyester|nylon|synthetic|fleece|acrylic|activewear|tech)\b/.test(lower)) fabric = 'Synthetic';
  else if (/\b(wool|merino|cashmere|tweed)\b/.test(lower)) fabric = 'Wool';
  else if (/\b(blend|viscose|rayon|silk)\b/.test(lower)) fabric = 'Blend';
  else if (/\b(cotton|oxford|chambray|twill|corduroy|chino|jersey|tee|t-shirt|poplin)\b/.test(lower)) fabric = 'Cotton';

  const noIron = /\b(no[- ]?iron|non[- ]?iron|wrinkle[- ]?free|easy[- ]?care|ready[- ]?to[- ]?wear|fleece|merino|sweater|knit|jeans?|denim)\b/.test(lower);

  return {
    category,
    isFormal,
    formality,
    fabric,
    noIron,
    styleTags: Array.from(styleSet).filter((t) => STYLE_OPTIONS.includes(t)),
  };
}

export function matchesGarmentSearch(garment, rawQuery) {
  const needle = String(rawQuery || '').trim().toLowerCase();
  if (!needle) return true;
  const hay = [
    garment.name,
    garment.brand,
    garment.color,
    garment.secondaryColor || '',
    garment.category,
    displayCategoryLabel(garment.category),
    garment.subCategory,
    garment.fabric || '',
    displayFabricLabel(garment.fabric),
    garment.noIron ? 'no iron no-iron ready to wear wrinkle free' : '',
    garment.notes,
    ...(garment.styleTags || []),
  ]
    .join(' ')
    .toLowerCase();

  if (hay.includes(needle)) return true;

  // Handle common hyphen/space and plural/alias queries (e.g. "no-iron", "formals")
  const normalizedNeedle = needle.replace(/-/g, ' ');
  if (normalizedNeedle !== needle && hay.includes(normalizedNeedle)) return true;
  const alias = normalizeStyleTag(needle).toLowerCase();
  if (alias !== needle && hay.includes(alias)) return true;
  if (needle.endsWith('s') && needle.length > 3 && hay.includes(needle.slice(0, -1))) return true;

  return false;
}
