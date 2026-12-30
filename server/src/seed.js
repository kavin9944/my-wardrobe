import crypto from 'node:crypto';
import { getStore, safeJsonParse } from './store/index.js';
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

export async function ensureDemoAccount(store = getStore()) {
  const existing = await store.getUserByEmail(DEMO_EMAIL);
  if (existing) {
    return existing.id;
  }

  const now = new Date().toISOString();
  const userId = 'usr_demo_household';
  await store.createUser({
    id: userId,
    email: DEMO_EMAIL,
    password_hash: hashPassword(DEMO_PASSWORD),
    is_demo: 1,
    created_at: now,
  });

  // Profile 1: Arjun (full rich wardrobe matching the reel feel)
  const arjunId = 'prf_demo_arjun';
  await store.createProfile({
    id: arjunId,
    user_id: userId,
    name: 'Arjun',
    wear_type: 'Menswear',
    styles_json: JSON.stringify(['Smart casual', 'Streetwear', 'Classic']),
    town: 'Surrey',
    latitude: 51.2362,
    longitude: -0.5704,
    photo_path: '/images/studio/profile-arjun.png',
    photo_consent: 1,
    avatar_variant: 'arjun',
    size_shirt: '39',
    size_tshirt: 'L',
    size_trousers: '32',
    size_shoes: 'UK 10',
    size_jacket: '40R',
    fit_notes: 'Zara runs slim, take L.',
    morning_alert_time: '07:30',
    morning_alert_enabled: 1,
    fav_shops: 'Uniqlo, Zara, COS',
    budget_shirt: 3500,
    budget_trousers: 4500,
    budget_shoes: 8000,
    budget_jacket: 9000,
    currency: 'INR',
    learned_likes_json: JSON.stringify({ navy: 3, cream: 2, terracotta: 2, blue: 1 }),
    learned_dislikes_json: JSON.stringify({ yellow: 2 }),
    onboarded: 1,
    created_at: now,
    updated_at: now,
  });

  // Profile 2: Meera (household switcher demo)
  const meeraId = 'prf_demo_meera';
  await store.createProfile({
    id: meeraId,
    user_id: userId,
    name: 'Meera',
    wear_type: 'Womenswear',
    styles_json: JSON.stringify(['Minimal', 'Smart casual']),
    town: 'Surrey',
    latitude: 51.2362,
    longitude: -0.5704,
    photo_path: '/images/studio/profile-meera.png',
    photo_consent: 1,
    avatar_variant: 'meera',
    size_shirt: 'S',
    size_tshirt: 'M',
    size_trousers: '28',
    size_shoes: 'UK 6',
    size_jacket: 'S',
    fit_notes: 'Prefers relaxed shoulder cuts.',
    morning_alert_time: '08:00',
    morning_alert_enabled: 0,
    fav_shops: 'COS, Muji, Fabindia',
    currency: 'INR',
    learned_likes_json: JSON.stringify({ olive: 2, cream: 2, white: 1 }),
    learned_dislikes_json: JSON.stringify({}),
    onboarded: 1,
    created_at: now,
    updated_at: now,
  });

  const arjunGarmentIds = [];
  for (let i = 0; i < SEED_GARMENTS.length; i += 1) {
    const g = SEED_GARMENTS[i];
    const gid = `gar_arjun_${String(i + 1).padStart(2, '0')}`;
    arjunGarmentIds.push(gid);
    await store.createGarment({
      id: gid,
      profile_id: arjunId,
      name: g.name,
      category: g.category,
      sub_category: g.subCategory,
      color: g.color,
      secondary_color: g.secondaryColor || '',
      brand: g.brand,
      style_tags_json: JSON.stringify(g.styleTags),
      seasons_json: JSON.stringify(g.seasons),
      formality: g.formality,
      warmth: g.warmth,
      rain_safe: g.rainSafe ? 1 : 0,
      fabric: g.fabric ?? null,
      no_iron: g.noIron ? 1 : 0,
      status: 'clean',
      image_path: g.imagePath,
      wear_count: g.wearCount,
      last_worn_at: null,
      notes: g.notes,
      source_url: '',
      created_at: now,
    });
  }

  for (let i = 0; i < MEERA_GARMENTS.length; i += 1) {
    const g = MEERA_GARMENTS[i];
    await store.createGarment({
      id: `gar_meera_${String(i + 1).padStart(2, '0')}`,
      profile_id: meeraId,
      name: g.name,
      category: g.category,
      sub_category: g.subCategory || '',
      color: g.color,
      secondary_color: '',
      brand: g.brand,
      style_tags_json: JSON.stringify(g.styleTags),
      seasons_json: JSON.stringify(g.seasons),
      formality: g.formality,
      warmth: g.warmth,
      rain_safe: g.rainSafe ? 1 : 0,
      fabric: g.fabric ?? null,
      no_iron: g.noIron ? 1 : 0,
      status: 'clean',
      image_path: g.imagePath,
      wear_count: g.wearCount,
      last_worn_at: null,
      notes: g.notes,
      source_url: '',
      created_at: now,
    });
  }

  // Initial saved memory note
  await store.createMemory({
    id: 'mem_demo_1',
    profile_id: arjunId,
    note: 'I never wear yellow.',
    source: 'manual',
    created_at: now,
  });

  // Seed one thoughtful initial Stylist thread
  await store.createStylistMessage({
    id: crypto.randomUUID(),
    profile_id: arjunId,
    role: 'user',
    content: 'Something more relaxed',
    outfits_json: '[]',
    missing_items_json: '[]',
    created_at: new Date(Date.now() - 2000).toISOString(),
  });

  await store.createStylistMessage({
    id: crypto.randomUUID(),
    profile_id: arjunId,
    role: 'assistant',
    content: "Let's keep it laid-back with soft layers and an easy fit. You'll want some warmth for the cool air too.",
    outfits_json: JSON.stringify([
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
    missing_items_json: JSON.stringify([]),
    created_at: new Date(Date.now() - 1000).toISOString(),
  });

  // Seed today's initial outfit featuring the signature look inspired by the reel
  const todayStr = new Date().toISOString().slice(0, 10);
  await store.createOrUpdateDailyOutfit({
    id: `day_${arjunId}_${todayStr}`,
    profile_id: arjunId,
    outfit_date: todayStr,
    garment_ids_json: JSON.stringify(['gar_arjun_05', 'gar_arjun_02', 'gar_arjun_12']),
    pinned_ids_json: '[]',
    occasions_json: JSON.stringify(['Filming today']),
    weather_summary: '6 to 12° and wet.',
    weather_temp_min: 6,
    weather_temp_max: 12,
    weather_is_wet: 1,
    rationale: 'The terracotta overshirt gives you a relaxed, sporty feel over the navy stripe knit on a grey, rainy day.',
    missing_items_json: JSON.stringify(['rain-proof shoes']),
    status: 'suggested',
    created_at: now,
    updated_at: now,
  });

  return userId;
}

export async function ensureDemoFormalSeed(store = getStore()) {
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

  for (const gid of demoFormalIds) {
    const row = await store.getGarment(gid, 'prf_demo_arjun') || await store.getGarment(gid, 'prf_demo_meera');
    if (!row) continue;
    const tags = safeJsonParse(row.style_tags_json, []);
    if (!tags.includes(FORMAL_STYLE)) {
      tags.unshift(FORMAL_STYLE);
      await store.updateGarment(gid, row.profile_id, { style_tags_json: JSON.stringify(tags) });
    }
  }

  // Ensure Meera's demo profile has the 2 formal staples without disturbing existing rows
  const meeraProfile = await store.getProfileById('prf_demo_meera');
  if (meeraProfile) {
    const now = new Date().toISOString();
    const meeraExtras = [
      { id: 'gar_meera_05', ...MEERA_GARMENTS[4] },
      { id: 'gar_meera_06', ...MEERA_GARMENTS[5] },
    ];
    for (const g of meeraExtras) {
      if (!g.name) continue;
      const existing = await store.getGarment(g.id, 'prf_demo_meera');
      if (existing) continue;
      await store.createGarment({
        id: g.id,
        profile_id: 'prf_demo_meera',
        name: g.name,
        category: g.category,
        sub_category: g.subCategory || '',
        color: g.color,
        secondary_color: '',
        brand: g.brand,
        style_tags_json: JSON.stringify(g.styleTags),
        seasons_json: JSON.stringify(g.seasons),
        formality: g.formality,
        warmth: g.warmth,
        rain_safe: g.rainSafe ? 1 : 0,
        fabric: g.fabric ?? null,
        no_iron: g.noIron ? 1 : 0,
        status: 'clean',
        image_path: g.imagePath,
        wear_count: g.wearCount,
        last_worn_at: null,
        notes: g.notes,
        source_url: '',
        created_at: now,
      });
    }
  }
}

export async function ensureDemoComfortSeed(store = getStore()) {
  // Non-destructive, idempotent enrichment adding fabric & no_iron defaults
  // ONLY to untouched seeded demo garments (never overwrites user-created profiles).
  for (let i = 0; i < SEED_GARMENTS.length; i += 1) {
    const g = SEED_GARMENTS[i];
    const gid = `gar_arjun_${String(i + 1).padStart(2, '0')}`;
    const row = await store.getGarment(gid, 'prf_demo_arjun');
    if (!row) continue;
    if (row.fabric === null && row.no_iron === 0) {
      await store.updateGarment(gid, 'prf_demo_arjun', { fabric: g.fabric ?? null, no_iron: g.noIron ? 1 : 0 });
    }
  }

  for (let i = 0; i < MEERA_GARMENTS.length; i += 1) {
    const g = MEERA_GARMENTS[i];
    const gid = `gar_meera_${String(i + 1).padStart(2, '0')}`;
    const row = await store.getGarment(gid, 'prf_demo_meera');
    if (!row) continue;
    if (row.fabric === null && row.no_iron === 0) {
      await store.updateGarment(gid, 'prf_demo_meera', { fabric: g.fabric ?? null, no_iron: g.noIron ? 1 : 0 });
    }
  }
}

export async function seedStarterWardrobeForProfile(profileId, store = getStore()) {
  const count = await store.countGarments(profileId);
  if (count > 0) return;
  const now = new Date().toISOString();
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
    await store.createGarment({
      id: `gar_${crypto.randomUUID().slice(0, 12)}`,
      profile_id: profileId,
      name: g.name,
      category: g.category,
      sub_category: g.subCategory,
      color: g.color,
      secondary_color: g.secondaryColor || '',
      brand: g.brand,
      style_tags_json: JSON.stringify(g.styleTags),
      seasons_json: JSON.stringify(g.seasons),
      formality: g.formality,
      warmth: g.warmth,
      rain_safe: g.rainSafe ? 1 : 0,
      fabric: g.fabric ?? null,
      no_iron: g.noIron ? 1 : 0,
      status: 'clean',
      image_path: g.imagePath,
      wear_count: 0,
      last_worn_at: null,
      notes: g.notes,
      source_url: '',
      created_at: now,
    });
  }
}
