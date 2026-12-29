import crypto from 'node:crypto';
import { getDb, safeJsonParse } from './db.js';
import { hashPassword } from './crypto.js';
import { FORMAL_STYLE } from '../../shared/styles.js';

export const DEMO_EMAIL = 'demo@dayrack.example';
export const DEMO_PASSWORD = 'demo-password-not-for-prod';

export const SEED_GARMENTS = [
  {
    name: 'Navy sherpa trucker jacket',
    category: 'outer',
    subCategory: 'jacket',
    color: 'navy',
    secondaryColor: 'cream',
    brand: 'Uniqlo',
    styleTags: ['Smart casual', 'Streetwear'],
    seasons: ['Autumn', 'Winter', 'Cool'],
    formality: 2,
    warmth: 3,
    rainSafe: true,
    fabric: 'Cotton',
    noIron: true,
    imagePath: '/images/garments/navy-sherpa-jacket.png',
    notes: 'Warm corduroy shell with sherpa lining. Works over knits and hoodies.',
    wearCount: 6,
  },
  {
    name: 'Terracotta utility overshirt',
    category: 'outer',
    subCategory: 'overshirt',
    color: 'terracotta',
    secondaryColor: '',
    brand: 'Zara',
    styleTags: ['Streetwear', 'Smart casual', 'Sporty'],
    seasons: ['All season'],
    formality: 2,
    warmth: 2,
    rainSafe: false,
    fabric: 'Cotton',
    noIron: false,
    imagePath: '/images/garments/terracotta-overshirt.png',
    notes: 'Adds colour on grey, rainy days. Easy relaxed cut.',
    wearCount: 4,
  },
  {
    name: 'Sage olive utility shirt',
    category: 'outer',
    subCategory: 'overshirt',
    color: 'olive',
    secondaryColor: '',
    brand: 'COS',
    styleTags: ['Smart casual', 'Minimal'],
    seasons: ['All season'],
    formality: 2,
    warmth: 2,
    rainSafe: false,
    fabric: 'Cotton',
    noIron: false,
    imagePath: '/images/garments/olive-utility-shirt.png',
    notes: 'Clean matte cotton twill. Great on camera over white tee.',
    wearCount: 5,
  },
  {
    name: 'Navy wool blazer',
    category: 'outer',
    subCategory: 'blazer',
    color: 'navy',
    secondaryColor: '',
    brand: 'Mango',
    styleTags: ['Formal wear', 'Classic', 'Smart casual'],
    seasons: ['All season'],
    formality: 4,
    warmth: 2,
    rainSafe: false,
    fabric: 'Wool',
    noIron: true,
    imagePath: '/images/garments/navy-wool-blazer.png',
    notes: 'Soft unlined shoulder. Ready for client pitches and evening dinners.',
    wearCount: 3,
  },
  {
    name: 'Navy & cream stripe sweater',
    category: 'top',
    subCategory: 'sweater',
    color: 'navy',
    secondaryColor: 'cream',
    brand: 'Marks & Spencer',
    styleTags: ['Smart casual', 'Streetwear', 'Classic'],
    seasons: ['Autumn', 'Winter', 'Cool'],
    formality: 2,
    warmth: 3,
    rainSafe: false,
    fabric: 'Wool',
    noIron: true,
    imagePath: '/images/garments/navy-stripe-sweater.png',
    notes: 'Thick ribbed knit with clean cream band across the chest.',
    wearCount: 7,
  },
  {
    name: 'Oat cream fleece half-zip',
    category: 'top',
    subCategory: 'fleece',
    color: 'cream',
    secondaryColor: 'navy',
    brand: 'Uniqlo',
    styleTags: ['Streetwear', 'Sporty', 'Minimal'],
    seasons: ['Autumn', 'Winter', 'Cool'],
    formality: 1,
    warmth: 3,
    rainSafe: false,
    fabric: 'Synthetic',
    noIron: true,
    imagePath: '/images/garments/cream-fleece-zip.png',
    notes: 'Soft layer for chilly commutes and laid-back studio days.',
    wearCount: 5,
  },
  {
    name: 'Sky chambray Oxford shirt',
    category: 'top',
    subCategory: 'shirt',
    color: 'sky',
    secondaryColor: '',
    brand: 'Everlane',
    styleTags: ['Formal wear', 'Smart casual', 'Classic', 'Minimal'],
    seasons: ['All season'],
    formality: 3,
    warmth: 1,
    rainSafe: false,
    fabric: 'Cotton',
    noIron: false,
    imagePath: '/images/garments/sky-oxford-shirt.png',
    notes: 'Breathable weave that pairs effortlessly with taupe chinos.',
    wearCount: 8,
  },
  {
    name: 'Off-white relaxed linen shirt',
    category: 'top',
    subCategory: 'shirt',
    color: 'white',
    secondaryColor: '',
    brand: 'Muji',
    styleTags: ['Minimal', 'Smart casual', 'Bohemian'],
    seasons: ['Spring', 'Summer', 'Warm'],
    formality: 2,
    warmth: 1,
    rainSafe: false,
    fabric: 'Linen',
    noIron: false,
    imagePath: '/images/garments/white-linen-shirt.png',
    notes: 'Wears cool in humid heat. Roll cuffs slightly for casual balance.',
    wearCount: 6,
  },
  {
    name: 'Charcoal merino turtleneck',
    category: 'top',
    subCategory: 'knit',
    color: 'charcoal',
    secondaryColor: '',
    brand: 'COS',
    styleTags: ['Formal wear', 'Minimal', 'Classic', 'Glamorous'],
    seasons: ['Autumn', 'Winter', 'Cool'],
    formality: 3,
    warmth: 3,
    rainSafe: false,
    fabric: 'Wool',
    noIron: true,
    imagePath: '/images/garments/charcoal-turtleneck.png',
    notes: 'Sharp under the navy wool blazer for evening events.',
    wearCount: 4,
  },
  {
    name: 'Royal blue silk kurta',
    category: 'traditional',
    subCategory: 'kurta',
    color: 'blue',
    secondaryColor: 'cream',
    brand: 'Fabindia',
    styleTags: ['Traditional', 'Glamorous'],
    seasons: ['All season'],
    formality: 4,
    warmth: 1,
    rainSafe: false,
    fabric: 'Blend',
    noIron: false,
    imagePath: '/images/garments/royal-blue-kurta.png',
    notes: 'Subtle tonal collar embroidery for festive gatherings and weddings.',
    wearCount: 2,
  },
  {
    name: 'Ivory shirt & gold-border veshti',
    category: 'traditional',
    subCategory: 'veshti set',
    color: 'cream',
    secondaryColor: 'white',
    brand: 'Ramraj',
    styleTags: ['Traditional', 'Classic'],
    seasons: ['Spring', 'Summer', 'All season'],
    formality: 4,
    warmth: 1,
    rainSafe: false,
    fabric: 'Cotton',
    noIron: false,
    imagePath: '/images/garments/cream-silk-veshti-shirt.png',
    notes: 'Crisp cotton ceremonial set with fine gold kasavu border.',
    wearCount: 1,
  },
  {
    name: 'Indigo straight selvedge jeans',
    category: 'bottom',
    subCategory: 'jeans',
    color: 'indigo',
    secondaryColor: '',
    brand: 'Uniqlo',
    styleTags: ['Streetwear', 'Smart casual', 'Classic'],
    seasons: ['All season'],
    formality: 2,
    warmth: 2,
    rainSafe: false,
    fabric: 'Denim',
    noIron: true,
    imagePath: '/images/garments/indigo-denim-jeans.png',
    notes: 'Mid-rise everyday staple that softens with every wear.',
    wearCount: 11,
  },
  {
    name: 'Taupe pleated chinos',
    category: 'bottom',
    subCategory: 'chinos',
    color: 'taupe',
    secondaryColor: '',
    brand: 'Zara',
    styleTags: ['Smart casual', 'Minimal', 'Classic', 'Formal wear'],
    seasons: ['All season'],
    formality: 3,
    warmth: 1,
    rainSafe: false,
    fabric: 'Cotton',
    noIron: true,
    imagePath: '/images/garments/taupe-chinos.png',
    notes: 'Clean tailored drape. Pairs best with navy, white, and olive.',
    wearCount: 7,
  },
  {
    name: 'Black wool tapered trousers',
    category: 'bottom',
    subCategory: 'trousers',
    color: 'black',
    secondaryColor: '',
    brand: 'COS',
    styleTags: ['Formal wear', 'Classic', 'Minimal', 'Glamorous'],
    seasons: ['All season'],
    formality: 4,
    warmth: 2,
    rainSafe: false,
    fabric: 'Wool',
    noIron: true,
    imagePath: '/images/garments/black-tailored-trousers.png',
    notes: 'Structured dress trouser for formal meetings and nights out.',
    wearCount: 4,
  },
  {
    name: 'White leather low sneakers',
    category: 'shoes',
    subCategory: 'sneakers',
    color: 'white',
    secondaryColor: '',
    brand: 'Veja',
    styleTags: ['Minimal', 'Smart casual', 'Streetwear', 'Sporty'],
    seasons: ['All season'],
    formality: 2,
    warmth: 1,
    rainSafe: false,
    fabric: null,
    noIron: true,
    imagePath: '/images/garments/white-leather-sneakers.png',
    notes: 'Clean minimalist silhouette. Best kept for dry pavements.',
    wearCount: 9,
  },
  {
    name: 'Espresso Chelsea boots',
    category: 'shoes',
    subCategory: 'boots',
    color: 'brown',
    secondaryColor: '',
    brand: 'Clarks',
    styleTags: ['Formal wear', 'Classic', 'Smart casual', 'Minimal'],
    seasons: ['Autumn', 'Winter', 'All season'],
    formality: 3,
    warmth: 2,
    rainSafe: true,
    fabric: null,
    noIron: true,
    imagePath: '/images/garments/brown-chelsea-boots.png',
    notes: 'Weather-treated leather sole that handles wet city streets.',
    wearCount: 5,
  },
  {
    name: 'Ecru canvas weekender tote',
    category: 'accessory',
    subCategory: 'bag',
    color: 'cream',
    secondaryColor: 'navy',
    brand: 'Everlane',
    styleTags: ['Minimal', 'Smart casual', 'Classic'],
    seasons: ['All season'],
    formality: 2,
    warmth: 1,
    rainSafe: false,
    fabric: 'Cotton',
    noIron: true,
    imagePath: '/images/garments/canvas-weekender-tote.png',
    notes: 'Fits a 14-inch laptop, charger pouch, and compact umbrella.',
    wearCount: 6,
  },
];

const MEERA_GARMENTS = [
  {
    name: 'Olive tailored overshirt',
    category: 'outer',
    subCategory: 'overshirt',
    color: 'olive',
    brand: 'COS',
    styleTags: ['Minimal', 'Smart casual'],
    seasons: ['All season'],
    formality: 2,
    warmth: 2,
    rainSafe: false,
    fabric: 'Cotton',
    noIron: false,
    imagePath: '/images/garments/olive-utility-shirt.png',
    notes: 'Relaxed shoulder for layering over white cotton tees.',
    wearCount: 4,
  },
  {
    name: 'Off-white relaxed linen shirt',
    category: 'top',
    subCategory: 'shirt',
    color: 'white',
    brand: 'Muji',
    styleTags: ['Minimal', 'Bohemian', 'Smart casual'],
    seasons: ['Spring', 'Summer'],
    formality: 2,
    warmth: 1,
    rainSafe: false,
    fabric: 'Linen',
    noIron: false,
    imagePath: '/images/garments/white-linen-shirt.png',
    notes: 'Breezy everyday staple.',
    wearCount: 6,
  },
  {
    name: 'Taupe pleated chinos',
    category: 'bottom',
    subCategory: 'trousers',
    color: 'taupe',
    brand: 'Zara',
    styleTags: ['Formal wear', 'Minimal', 'Classic', 'Smart casual'],
    seasons: ['All season'],
    formality: 3,
    warmth: 1,
    rainSafe: false,
    fabric: 'Cotton',
    noIron: true,
    imagePath: '/images/garments/taupe-chinos.png',
    notes: 'High-waisted drape with comfortable pockets.',
    wearCount: 5,
  },
  {
    name: 'White leather low sneakers',
    category: 'shoes',
    subCategory: 'sneakers',
    color: 'white',
    brand: 'Veja',
    styleTags: ['Minimal', 'Sporty', 'Streetwear'],
    seasons: ['All season'],
    formality: 2,
    warmth: 1,
    rainSafe: false,
    fabric: null,
    noIron: true,
    imagePath: '/images/garments/white-leather-sneakers.png',
    notes: 'Goes with linen and tailored trousers alike.',
    wearCount: 8,
  },
  {
    name: 'Navy tailored wool blazer',
    category: 'outer',
    subCategory: 'blazer',
    color: 'navy',
    brand: 'Mango',
    styleTags: ['Formal wear', 'Classic', 'Smart casual'],
    seasons: ['All season'],
    formality: 4,
    warmth: 2,
    rainSafe: false,
    fabric: 'Wool',
    noIron: true,
    imagePath: '/images/garments/navy-wool-blazer.png',
    notes: 'Structured work blazer for presentations and formal meetings.',
    wearCount: 2,
  },
  {
    name: 'Black wool tapered trousers',
    category: 'bottom',
    subCategory: 'trousers',
    color: 'black',
    brand: 'COS',
    styleTags: ['Formal wear', 'Classic', 'Minimal'],
    seasons: ['All season'],
    formality: 4,
    warmth: 2,
    rainSafe: false,
    fabric: 'Wool',
    noIron: true,
    imagePath: '/images/garments/black-tailored-trousers.png',
    notes: 'Clean tailored trousers suited for Formal wear rotation.',
    wearCount: 3,
  },
];

export function ensureDemoAccount(db = getDb()) {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(DEMO_EMAIL);
  if (existing) {
    return existing.id;
  }

  const now = new Date().toISOString();
  const userId = 'usr_demo_household';
  db.prepare(
    'INSERT INTO users (id, email, password_hash, is_demo, created_at) VALUES (?, ?, ?, 1, ?)'
  ).run(userId, DEMO_EMAIL, hashPassword(DEMO_PASSWORD), now);

  // Profile 1: Arjun (full rich wardrobe matching the reel feel)
  const arjunId = 'prf_demo_arjun';
  db.prepare(
    `INSERT INTO profiles (
      id, user_id, name, wear_type, styles_json, town, latitude, longitude,
      photo_path, photo_consent, avatar_variant,
      size_shirt, size_tshirt, size_trousers, size_shoes, size_jacket, fit_notes,
      morning_alert_time, morning_alert_enabled,
      fav_shops, budget_shirt, budget_trousers, budget_shoes, budget_jacket, currency,
      learned_likes_json, learned_dislikes_json, onboarded, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).run(
    arjunId,
    userId,
    'Arjun',
    'Menswear',
    JSON.stringify(['Smart casual', 'Streetwear', 'Classic']),
    'Surrey',
    51.2362,
    -0.5704,
    '/images/studio/profile-arjun.png',
    'arjun',
    '39',
    'L',
    '32',
    'UK 10',
    '40R',
    'Zara runs slim, take L.',
    '07:30',
    'Uniqlo, Zara, COS',
    3500,
    4500,
    8000,
    9000,
    'INR',
    JSON.stringify({ navy: 3, cream: 2, terracotta: 2, blue: 1 }),
    JSON.stringify({ yellow: 2 }),
    now,
    now
  );

  // Profile 2: Meera (household switcher demo)
  const meeraId = 'prf_demo_meera';
  db.prepare(
    `INSERT INTO profiles (
      id, user_id, name, wear_type, styles_json, town, latitude, longitude,
      photo_path, photo_consent, avatar_variant,
      size_shirt, size_tshirt, size_trousers, size_shoes, size_jacket, fit_notes,
      morning_alert_time, morning_alert_enabled,
      fav_shops, currency, learned_likes_json, learned_dislikes_json, onboarded, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 1, ?, ?)`
  ).run(
    meeraId,
    userId,
    'Meera',
    'Womenswear',
    JSON.stringify(['Minimal', 'Smart casual']),
    'Surrey',
    51.2362,
    -0.5704,
    '/images/studio/profile-meera.png',
    'meera',
    'S',
    'M',
    '28',
    'UK 6',
    'S',
    'Prefers relaxed shoulder cuts.',
    '08:00',
    'COS, Muji, Fabindia',
    'INR',
    JSON.stringify({ olive: 2, cream: 2, white: 1 }),
    JSON.stringify({}),
    now,
    now
  );

  const insertGarment = db.prepare(
    `INSERT INTO garments (
      id, profile_id, name, category, sub_category, color, secondary_color, brand,
      style_tags_json, seasons_json, formality, warmth, rain_safe, fabric, no_iron, status,
      image_path, wear_count, notes, source_url, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'clean', ?, ?, ?, '', ?)`
  );

  const arjunGarmentIds = [];
  for (let i = 0; i < SEED_GARMENTS.length; i += 1) {
    const g = SEED_GARMENTS[i];
    const gid = `gar_arjun_${String(i + 1).padStart(2, '0')}`;
    arjunGarmentIds.push(gid);
    insertGarment.run(
      gid,
      arjunId,
      g.name,
      g.category,
      g.subCategory,
      g.color,
      g.secondaryColor || '',
      g.brand,
      JSON.stringify(g.styleTags),
      JSON.stringify(g.seasons),
      g.formality,
      g.warmth,
      g.rainSafe ? 1 : 0,
      g.fabric ?? null,
      g.noIron ? 1 : 0,
      g.imagePath,
      g.wearCount,
      g.notes,
      now
    );
  }

  for (let i = 0; i < MEERA_GARMENTS.length; i += 1) {
    const g = MEERA_GARMENTS[i];
    insertGarment.run(
      `gar_meera_${String(i + 1).padStart(2, '0')}`,
      meeraId,
      g.name,
      g.category,
      g.subCategory || '',
      g.color,
      '',
      g.brand,
      JSON.stringify(g.styleTags),
      JSON.stringify(g.seasons),
      g.formality,
      g.warmth,
      g.rainSafe ? 1 : 0,
      g.fabric ?? null,
      g.noIron ? 1 : 0,
      g.imagePath,
      g.wearCount,
      g.notes,
      now
    );
  }

  // Initial saved memory note
  db.prepare(
    'INSERT INTO memories (id, profile_id, note, source, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run('mem_demo_1', arjunId, 'I never wear yellow.', 'manual', now);

  // Seed one thoughtful initial Stylist thread
  db.prepare(
    `INSERT INTO stylist_messages (id, profile_id, role, content, outfits_json, missing_items_json, created_at)
     VALUES (?, ?, 'user', ?, '[]', '[]', ?)`
  ).run(crypto.randomUUID(), arjunId, 'Something more relaxed', now);

  db.prepare(
    `INSERT INTO stylist_messages (id, profile_id, role, content, outfits_json, missing_items_json, created_at)
     VALUES (?, ?, 'assistant', ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    arjunId,
    "Let's keep it laid-back with soft layers and an easy fit. You'll want some warmth for the cool air too.",
    JSON.stringify([
      {
        garmentIds: ['gar_arjun_05', 'gar_arjun_02', 'gar_arjun_12'],
        rationale: 'The terracotta overshirt lifts the navy knit and denim on a grey day.',
        missingItems: [],
        feedback: 'like',
      },
      {
        garmentIds: ['gar_arjun_06', 'gar_arjun_03', 'gar_arjun_12'],
        rationale: 'The soft oat fleece keeps you cosy with an easy, camera-clean palette.',
        missingItems: [],
        feedback: null,
      },
    ]),
    JSON.stringify([]),
    new Date(Date.now() + 1000).toISOString()
  );

  // Seed today's initial outfit featuring the signature look inspired by the reel
  const todayStr = new Date().toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO daily_outfits (
      id, profile_id, outfit_date, garment_ids_json, pinned_ids_json, occasions_json,
      weather_summary, weather_temp_min, weather_temp_max, weather_is_wet,
      rationale, missing_items_json, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, '[]', ?, ?, 6, 12, 1, ?, ?, 'suggested', ?, ?)`
  ).run(
    `day_${arjunId}_${todayStr}`,
    arjunId,
    todayStr,
    JSON.stringify(['gar_arjun_05', 'gar_arjun_02', 'gar_arjun_12']),
    JSON.stringify(['Filming today']),
    '6 to 12° and wet.',
    'The terracotta overshirt gives you a relaxed, sporty feel over the navy stripe knit on a grey, rainy day.',
    JSON.stringify(['rain-proof shoes']),
    now,
    now
  );

  return userId;
}

export function ensureDemoFormalSeed(db = getDb()) {
  // Non-destructive, idempotent enrichment for existing demo household formal pieces only.
  // Never touches user-created profiles or deletes any existing rows.
  const demoFormalIds = [
    'gar_arjun_04', // Navy wool blazer
    'gar_arjun_07', // Sky chambray Oxford shirt
    'gar_arjun_09', // Charcoal merino turtleneck
    'gar_arjun_13', // Taupe pleated chinos
    'gar_arjun_14', // Black wool tapered trousers
    'gar_arjun_16', // Espresso Chelsea boots
    'gar_meera_03', // Taupe pleated chinos
  ];
  const selectRow = db.prepare('SELECT id, style_tags_json FROM garments WHERE id = ?');
  const updateTags = db.prepare('UPDATE garments SET style_tags_json = ? WHERE id = ?');

  for (const gid of demoFormalIds) {
    const row = selectRow.get(gid);
    if (!row) continue;
    const tags = safeJsonParse(row.style_tags_json, []);
    if (!tags.includes(FORMAL_STYLE)) {
      tags.unshift(FORMAL_STYLE);
      updateTags.run(JSON.stringify(tags), gid);
    }
  }

  // Ensure Meera's demo profile has the 2 formal staples without disturbing existing rows
  const meeraProfile = db.prepare('SELECT id FROM profiles WHERE id = ?').get('prf_demo_meera');
  if (meeraProfile) {
    const now = new Date().toISOString();
    const insertIfMissing = db.prepare(
      `INSERT OR IGNORE INTO garments (
        id, profile_id, name, category, sub_category, color, secondary_color, brand,
        style_tags_json, seasons_json, formality, warmth, rain_safe, fabric, no_iron, status,
        image_path, wear_count, notes, source_url, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, 'clean', ?, ?, ?, '', ?)`
    );
    const meeraExtras = [
      { id: 'gar_meera_05', ...MEERA_GARMENTS[4] },
      { id: 'gar_meera_06', ...MEERA_GARMENTS[5] },
    ];
    for (const g of meeraExtras) {
      if (!g.name) continue;
      insertIfMissing.run(
        g.id,
        'prf_demo_meera',
        g.name,
        g.category,
        g.subCategory || '',
        g.color,
        g.brand,
        JSON.stringify(g.styleTags),
        JSON.stringify(g.seasons),
        g.formality,
        g.warmth,
        g.rainSafe ? 1 : 0,
        g.fabric ?? null,
        g.noIron ? 1 : 0,
        g.imagePath,
        g.wearCount,
        g.notes,
        now
      );
    }
  }
}

export function ensureDemoComfortSeed(db = getDb()) {
  // Non-destructive, idempotent enrichment adding fabric & no_iron defaults
  // ONLY to untouched seeded demo garments (never overwrites user-created profiles).
  const selectById = db.prepare('SELECT id, fabric, no_iron FROM garments WHERE id = ?');
  const updateComfort = db.prepare('UPDATE garments SET fabric = ?, no_iron = ? WHERE id = ?');

  for (let i = 0; i < SEED_GARMENTS.length; i += 1) {
    const g = SEED_GARMENTS[i];
    const gid = `gar_arjun_${String(i + 1).padStart(2, '0')}`;
    const row = selectById.get(gid);
    if (!row) continue;
    if (row.fabric === null && row.no_iron === 0) {
      updateComfort.run(g.fabric ?? null, g.noIron ? 1 : 0, gid);
    }
  }

  for (let i = 0; i < MEERA_GARMENTS.length; i += 1) {
    const g = MEERA_GARMENTS[i];
    const gid = `gar_meera_${String(i + 1).padStart(2, '0')}`;
    const row = selectById.get(gid);
    if (!row) continue;
    if (row.fabric === null && row.no_iron === 0) {
      updateComfort.run(g.fabric ?? null, g.noIron ? 1 : 0, gid);
    }
  }
}

export function seedStarterWardrobeForProfile(profileId, db = getDb()) {
  const count = db.prepare('SELECT COUNT(*) as cnt FROM garments WHERE profile_id = ?').get(profileId).cnt;
  if (count > 0) return;
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO garments (
      id, profile_id, name, category, sub_category, color, secondary_color, brand,
      style_tags_json, seasons_json, formality, warmth, rain_safe, fabric, no_iron, status,
      image_path, wear_count, notes, source_url, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'clean', ?, 0, ?, '', ?)`
  );
  // Balanced 6-piece starter wardrobe including Formal wear staples + everyday smart casual pieces
  const starterNames = [
    'Navy wool blazer',
    'Sky chambray Oxford shirt',
    'Black wool tapered trousers',
    'Espresso Chelsea boots',
    'Terracotta utility overshirt',
    'Indigo straight selvedge jeans',
  ];
  const starterItems = starterNames
    .map((n) => SEED_GARMENTS.find((g) => g.name === n))
    .filter(Boolean);

  for (const g of starterItems) {
    insert.run(
      `gar_${crypto.randomUUID().slice(0, 12)}`,
      profileId,
      g.name,
      g.category,
      g.subCategory,
      g.color,
      g.secondaryColor || '',
      g.brand,
      JSON.stringify(g.styleTags),
      JSON.stringify(g.seasons),
      g.formality,
      g.warmth,
      g.rainSafe ? 1 : 0,
      g.fabric ?? null,
      g.noIron ? 1 : 0,
      g.imagePath,
      g.notes,
      now
    );
  }
}
