import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Point database & uploads to isolated temp directory before loading server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dayrack-test-'));
process.env.DB_BACKEND = 'sqlite';
process.env.DATABASE_PATH = path.join(tmpDir, 'test.sqlite');
process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');
process.env.DAYRACK_SECRET = 'test-secret-key-for-automated-suite-1234567890';
process.env.ENABLE_DEMO_ACCOUNT = 'true';
// Keep automated tests isolated from local .env Cloudinary credentials
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';

const { createApp } = await import('../src/index.js');
const { getDb, resetDbHandle } = await import('../src/db.js');
const { ensureDemoAccount, ensureDemoFormalSeed, ensureDemoComfortSeed } = await import('../src/seed.js');
const { getStore, resetStoreHandle } = await import('../src/store/index.js');
const { isPrivateIp, assertSafeExternalUrl, detectImageType } = await import('../src/security.js');
const { extractTodayHints } = await import('../src/services/calendar.js');
const { generateOutfits, buildStylistReply, extractBannedColors, parsePromptIntent, computeWardrobeGaps, formatLearnedSummary } = await import('../src/services/stylistEngine.js');
const { encryptSecret, decryptSecret, maskApiKey } = await import('../src/crypto.js');
const { STYLE_OPTIONS, FABRIC_OPTIONS, SIMPLE_CATEGORY_OPTIONS, SIMPLE_FABRIC_OPTIONS, getDefaultStyleAndFormality, getLocalDateStr, inferGarmentMetadata, resolveColorHex, normalizeColorName, deltaE2000, rgbToLab, nearestPerceptualColor } = await import('../../shared/styles.js');
const { buildDaySplitsFromHourly, buildWeatherEssentials, getForecastForProfile } = await import('../src/services/weather.js');
const { analyzeGarmentPhotoWithGemini, pickContrastOutfitWithGemini, planCalendarWithGemini, sanitizeModelName } = await import('../src/services/aiProviders.js');
const { getLanAddresses } = await import('../src/network.js');
const { pickTomorrowPair } = await import('../src/services/tomorrowPicker.js');
const { createSession, SESSION_COOKIE } = await import('../src/auth.js');

const db = getDb();
const store = getStore();
await ensureDemoAccount(store);
const app = createApp();
const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

let cookieHeader = '';
async function req(method, urlPath, body, extraHeaders = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.getSetCookie?.() || [];
  if (setCookie.length > 0) {
    cookieHeader = setCookie.map((c) => c.split(';')[0]).join('; ');
  }
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function createIsolatedUserSession(email, profileName) {
  const now = new Date().toISOString();
  const userId = `usr_${Math.random().toString(36).slice(2, 12)}`;
  const profileId = `prof_${Math.random().toString(36).slice(2, 12)}`;
  await store.createUser({ id: userId, email, password_hash: 'firebase_google_only', is_demo: 0, created_at: now });
  await store.createProfile({
    id: profileId,
    user_id: userId,
    name: profileName,
    wear_type: 'Menswear',
    styles_json: JSON.stringify(['Smart casual']),
    town: 'Bengaluru',
    latitude: 12.9716,
    longitude: 77.5946,
    onboarded: 0,
    created_at: now,
    updated_at: now,
  });
  const { token } = await createSession(userId);
  cookieHeader = `${SESSION_COOKIE}=${token}`;
  return { userId, profileId };
}

test.after(() => {
  server.close();
  resetDbHandle();
  resetStoreHandle();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('security: private IP and SSRF protection block internal URLs', async () => {
  assert.equal(isPrivateIp('127.0.0.1'), true);
  assert.equal(isPrivateIp('10.0.0.5'), true);
  assert.equal(isPrivateIp('169.254.169.254'), true);
  assert.equal(isPrivateIp('192.168.1.10'), true);
  assert.equal(isPrivateIp('::1'), true);
  assert.equal(isPrivateIp('93.184.216.34'), false);

  await assert.rejects(() => assertSafeExternalUrl('http://localhost:4000/api/health'));
  await assert.rejects(() => assertSafeExternalUrl('http://127.0.0.1/secret'));
  await assert.rejects(() => assertSafeExternalUrl('file:///etc/passwd'));
});

test('crypto: AES-256-GCM round-trip and key masking', () => {
  const sample = 'sk-proj-1234567890abcdef';
  const enc = encryptSecret(sample);
  assert.ok(enc && !enc.includes(sample));
  assert.equal(decryptSecret(enc), sample);
  assert.equal(maskApiKey(sample), 'sk-••••cdef');
});

test('security: image magic byte detection rejects fake PNG payloads', () => {
  const fake = Buffer.from('not really an image file at all');
  assert.equal(detectImageType(fake), null);
  const realPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.deepEqual(detectImageType(realPngHeader), { mime: 'image/png', ext: 'png' });
});

test('calendar: .ics parser maps keywords locally without exposing event titles', () => {
  const today = getLocalDateStr().replace(/-/g, '');
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    `DTSTART:${today}T090000Z`,
    'SUMMARY:Confidential client pitch with Acme Corp',
    'END:VEVENT',
    'BEGIN:VEVENT',
    `DTSTART:${today}T150000Z`,
    'SUMMARY:YouTube filming session',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const result = extractTodayHints(ics);
  assert.equal(result.todayEventsCount, 2);
  assert.ok(result.hints.includes('Client meeting'));
  assert.ok(result.hints.includes('Filming today'));
  assert.ok(!JSON.stringify(result).includes('Acme Corp'));
  assert.ok(extractTodayHints(ics, '2026-12-31').hints.includes('Casual day'));
  assert.ok(!extractTodayHints(ics, '2026-12-30').hints.includes('Casual day'));
});

test('stylistEngine: honors banned colors from memory and pins', () => {
  const garments = [
    { id: 'g1', name: 'Yellow Tee', category: 'top', color: 'yellow', styleTags: ['Casual'], formality: 1, warmth: 1, rainSafe: false, status: 'clean' },
    { id: 'g2', name: 'Navy Knit', category: 'top', color: 'navy', styleTags: ['Smart casual'], formality: 2, warmth: 3, rainSafe: false, status: 'clean' },
    { id: 'g3', name: 'Cream Chinos', category: 'bottom', color: 'cream', styleTags: ['Smart casual'], formality: 2, warmth: 1, rainSafe: false, status: 'clean' },
    { id: 'g4', name: 'Brown Boots', category: 'shoes', color: 'brown', styleTags: ['Classic'], formality: 3, warmth: 2, rainSafe: true, status: 'clean' },
  ];
  const memories = [{ note: 'I never wear yellow' }];
  assert.ok(extractBannedColors(memories).has('yellow'));
  const picks = generateOutfits({
    garments,
    profile: { styles: ['Smart casual'], learned: { likes: {}, dislikes: {} } },
    weather: { tempMin: 8, tempMax: 12, isWet: true },
    occasions: [],
    pinnedIds: ['g2'],
    memories,
    count: 1,
  });
  assert.equal(picks.length, 1);
  assert.ok(picks[0].garmentIds.includes('g2'));
  assert.ok(!picks[0].garmentIds.includes('g1'));

  const reply = buildStylistReply({
    message: 'Something more relaxed please',
    garments,
    profile: { styles: ['Smart casual'], learned: {} },
    weather: { tempMin: 8, tempMax: 12, isWet: true },
    occasions: [],
    memories,
  });
  assert.ok(reply.content.length > 10);
  assert.ok(reply.outfits.length >= 1);
});

test('API end-to-end: health, auth, demo, profiles, garments CRUD, today, stylist, AI encryption, export', async () => {
  // 1. Health
  const health = await req('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');

  // 2. Unauthenticated rejected
  const unauth = await req('GET', '/api/profiles');
  assert.equal(unauth.status, 401);

  // 3. Demo workspace sign-in
  const demo = await req('POST', '/api/auth/demo');
  assert.equal(demo.status, 200);
  assert.equal(demo.data.authenticated, true);
  assert.ok(demo.data.profiles.length >= 2);
  const arjunId = demo.data.profiles[0].id;

  // 4. Today outfit flow: get -> pin -> regenerate -> wear -> undo
  const today = await req('GET', `/api/profiles/${arjunId}/today`);
  assert.equal(today.status, 200);
  assert.ok(today.data.outfit.garments.length >= 2);
  const firstGid = today.data.outfit.garments[0].id;

  const pinned = await req('POST', `/api/profiles/${arjunId}/today/pin`, { garmentId: firstGid });
  assert.equal(pinned.status, 200);
  assert.ok(pinned.data.outfit.pinnedIds.includes(firstGid));

  const regen = await req('POST', `/api/profiles/${arjunId}/today/regenerate`);
  assert.equal(regen.status, 200);
  assert.ok(regen.data.outfit.garmentIds.includes(firstGid));

  const worn = await req('POST', `/api/profiles/${arjunId}/today/wear`);
  assert.equal(worn.status, 200);
  assert.equal(worn.data.outfit.status, 'worn');

  const undone = await req('POST', `/api/profiles/${arjunId}/today/undo`);
  assert.equal(undone.status, 200);
  assert.equal(undone.data.outfit.status, 'suggested');

  // 5. Garment CRUD + search
  const created = await req('POST', `/api/profiles/${arjunId}/garments`, {
    name: 'Test Charcoal Overshirt',
    category: 'outer',
    color: 'charcoal',
    brand: 'Muji',
    styleTags: ['Minimal'],
    formality: 2,
    warmth: 2,
    rainSafe: false,
  });
  assert.equal(created.status, 201);
  const gid = created.data.garment.id;

  const searched = await req('GET', `/api/profiles/${arjunId}/garments?q=Test%20Charcoal`);
  assert.equal(searched.status, 200);
  assert.ok(searched.data.garments.some((g) => g.id === gid));

  const patched = await req('PATCH', `/api/profiles/${arjunId}/garments/${gid}`, { status: 'laundry' });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.garment.status, 'laundry');

  const deleted = await req('DELETE', `/api/profiles/${arjunId}/garments/${gid}`);
  assert.equal(deleted.status, 200);

  // 6. SSRF rejection via URL import endpoint
  const ssrf = await req('POST', `/api/profiles/${arjunId}/garments/from-url`, {
    url: 'http://127.0.0.1:4000/api/health',
  });
  assert.equal(ssrf.status, 400);

  // 7. Stylist chat
  const chat = await req('POST', `/api/profiles/${arjunId}/stylist`, {
    message: 'Client meeting tomorrow in the rain',
  });
  assert.equal(chat.status, 200);
  assert.ok(chat.data.messages.length >= 2);

  // 8. BYO-AI key stored encrypted and NEVER returned raw
  const saveKey = await req('POST', `/api/profiles/${arjunId}/ai`, {
    provider: 'gemini',
    apiKey: 'AIzaSyFakeTestKey9876543210',
  });
  assert.equal(saveKey.status, 200);
  assert.equal(saveKey.data.keyHint, 'AIz••••3210');

  const listAi = await req('GET', `/api/profiles/${arjunId}/ai`);
  assert.equal(listAi.status, 200);
  assert.ok(!JSON.stringify(listAi.data).includes('AIzaSyFakeTestKey9876543210'));

  const delAi = await req('DELETE', `/api/profiles/${arjunId}/ai/gemini`);
  assert.equal(delAi.status, 200);

  // 9. Data export excludes secrets
  const exp = await req('GET', `/api/profiles/${arjunId}/export`);
  assert.equal(exp.status, 200);
  assert.ok(exp.data.garments.length >= 10);
  assert.ok(!JSON.stringify(exp.data).includes('api_key_enc'));

  // 10. Memory add & delete
  const mem = await req('POST', `/api/profiles/${arjunId}/memory`, { note: 'Prefer navy over black' });
  assert.equal(mem.status, 201);
  const memObj = mem.data.profile.memories.find((m) => m.note === 'Prefer navy over black');
  assert.ok(memObj);
  const delMem = await req('DELETE', `/api/profiles/${arjunId}/memory/${memObj.id}`);
  assert.equal(delMem.status, 200);

  // 11. Separate user session + tenant isolation (password registration removed in favor of Firebase Auth)
  await createIsolatedUserSession('isolated@dayrack.example', 'Nikhil');
  const forbidden = await req('GET', `/api/profiles/${arjunId}`);
  assert.equal(forbidden.status, 404);
});

test('Formal wear end-to-end workflow: validation, seed, search, auto-tag, outfit scoring, stylist, feedback, calendar, gaps, export', async () => {
  assert.ok(STYLE_OPTIONS.includes('Formal wear'));
  assert.equal(STYLE_OPTIONS.length, 9);

  // Auto-tagging metadata inference
  const suitMeta = inferGarmentMetadata('Charcoal tailored wool blazer');
  assert.equal(suitMeta.category, 'outer');
  assert.equal(suitMeta.formality, 4);
  assert.ok(suitMeta.styleTags.includes('Formal wear'));

  const derbyMeta = inferGarmentMetadata('Black leather oxford dress shoes');
  assert.equal(derbyMeta.category, 'shoes');
  assert.equal(derbyMeta.formality, 4);
  assert.ok(derbyMeta.styleTags.includes('Formal wear'));

  // NLP parser formal keywords
  for (const prompt of ['formal', 'formals', 'formal wear', 'office formal', 'business formal', 'interview', 'suit', 'boardroom']) {
    const intent = parsePromptIntent(prompt);
    assert.equal(intent.preferFormal, true, `Expected preferFormal for "${prompt}"`);
    assert.ok(intent.requestedStyles.includes('Formal wear'));
  }

  // Calendar formal cues (privacy preserved)
  const today = getLocalDateStr().replace(/-/g, '');
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    `DTSTART:${today}T100000Z`,
    'SUMMARY:Boardroom corporate review with SecretCo',
    'END:VEVENT',
    'BEGIN:VEVENT',
    `DTSTART:${today}T200000Z`,
    'SUMMARY:Annual black tie banquet',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const hints = extractTodayHints(ics);
  assert.ok(hints.hints.includes('Client meeting'));
  assert.ok(hints.hints.includes('Formal dinner'));
  assert.ok(!JSON.stringify(hints).includes('SecretCo'));

  // Non-destructive formal seed migration check
  await ensureDemoFormalSeed(store);
  const demo = await req('POST', '/api/auth/demo');
  assert.equal(demo.status, 200);
  const arjunId = demo.data.profiles.find((p) => p.name === 'Arjun').id;
  const meeraId = demo.data.profiles.find((p) => p.name === 'Meera').id;

  const arjunFormalSearch = await req('GET', `/api/profiles/${arjunId}/garments?q=formals`);
  assert.equal(arjunFormalSearch.status, 200);
  assert.ok(arjunFormalSearch.data.garments.length >= 4);

  const meeraFormalSearch = await req('GET', `/api/profiles/${meeraId}/garments?style=Formal%20wear`);
  assert.equal(meeraFormalSearch.status, 200);
  assert.ok(meeraFormalSearch.data.garments.length >= 2);

  // Create fresh isolated user with all 9 styles including Formal wear + invalid style rejection
  const { profileId: pid } = await createIsolatedUserSession('formaluser@dayrack.example', 'Riya');

  const badStyle = await req('PATCH', `/api/profiles/${pid}`, { styles: ['NotARealStyle'] });
  assert.equal(badStyle.status, 400);

  const saveAllNine = await req('PATCH', `/api/profiles/${pid}`, {
    styles: STYLE_OPTIONS,
    onboarded: true,
    shopping: { budgetShirt: 4000, budgetTrousers: 5500, budgetShoes: 9000, budgetJacket: 12000, currency: 'INR' },
  });
  assert.equal(saveAllNine.status, 200);
  assert.ok(saveAllNine.data.profile.styles.includes('Formal wear'));
  assert.equal(saveAllNine.data.profile.styles.length, 9);

  // Empty Formal wear closet -> gap analysis recommends formal essentials with budgets
  const gapItems = saveAllNine.data.profile.wardrobeGaps.map((g) => g.item);
  assert.ok(gapItems.some((i) => i.includes('blazer')));
  assert.ok(gapItems.some((i) => i.includes('formal dress shirt')));
  assert.ok(gapItems.some((i) => i.includes('formal trousers')));
  assert.ok(gapItems.some((i) => i.includes('dress shoes')));
  const blazerGap = saveAllNine.data.profile.wardrobeGaps.find((g) => g.category === 'outer');
  assert.equal(blazerGap.budget, 12000);

  // Also check computeWardrobeGaps directly with a formal profile
  const directGaps = computeWardrobeGaps([], { budgetJacket: 9999 }, { styles: ['Formal wear'] });
  assert.equal(directGaps.find((g) => g.category === 'outer')?.budget, 9999);

  // Keep only Formal wear on profile, add mix of casual + formal items, confirm outfit scoring boosts formal
  await req('PATCH', `/api/profiles/${pid}`, { styles: ['Formal wear'] });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Graphic Hoodie', category: 'top', color: 'grey', styleTags: ['Streetwear'], formality: 1, warmth: 3 });
  const formalShirt = await req('POST', `/api/profiles/${pid}/garments`, { name: 'Crisp Formal White Shirt', category: 'top', color: 'white' });
  assert.equal(formalShirt.status, 201);
  assert.ok(formalShirt.data.garment.styleTags.includes('Formal wear'));
  assert.equal(formalShirt.data.garment.formality, 4);

  const formalBlazer = await req('POST', `/api/profiles/${pid}/garments`, { name: 'Navy Suit Blazer', category: 'outer', color: 'navy' });
  assert.ok(formalBlazer.data.garment.styleTags.includes('Formal wear'));

  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Black Formal Trousers', category: 'bottom', color: 'black' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Ripped Jeans', category: 'bottom', color: 'indigo', styleTags: ['Streetwear'], formality: 1 });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Black Oxford Shoes', category: 'shoes', color: 'black' });

  // Verify outfit generation favors formal pieces
  const todayRes = await req('GET', `/api/profiles/${pid}/today`);
  assert.equal(todayRes.status, 200);
  const pickedNames = todayRes.data.outfit.garments.map((g) => g.name);
  assert.ok(pickedNames.includes('Crisp Formal White Shirt'));
  assert.ok(pickedNames.includes('Black Formal Trousers'));

  // Stylist prompt "formal wear" + feedback updates learned_likes_json
  const chat = await req('POST', `/api/profiles/${pid}/stylist`, { message: 'Need formal wear for an interview' });
  assert.equal(chat.status, 200);
  const lastAssistant = chat.data.messages.filter((m) => m.role === 'assistant').pop();
  assert.ok(lastAssistant.content.toLowerCase().includes('formal wear'));
  const firstOutfit = lastAssistant.outfits[0];

  const fb = await req('POST', `/api/profiles/${pid}/outfits/feedback`, {
    garmentIds: firstOutfit.garmentIds,
    sentiment: 'like',
    messageId: lastAssistant.id,
    outfitIndex: 0,
  });
  assert.equal(fb.status, 200);
  assert.ok((fb.data.learned.likes['formal wear'] || 0) >= 1);
  assert.ok(formatLearnedSummary(fb.data.learned).some((line) => line.includes('formal wear')));

  // Verify Export JSON contains Formal wear across profile, garments, learned & gaps
  const exp = await req('GET', `/api/profiles/${pid}/export`);
  assert.equal(exp.status, 200);
  assert.ok(exp.data.profile.styles.includes('Formal wear'));
  assert.ok(exp.data.garments.some((g) => g.styleTags.includes('Formal wear')));
  assert.ok((exp.data.profile.learned.likes['formal wear'] || 0) >= 1);
  assert.ok(Array.isArray(exp.data.wardrobeGaps));

  // Verify starter wardrobe preload includes Formal wear staples
  const starterProf = await req('POST', '/api/profiles', {
    name: 'Starter Test',
    wearType: 'Both',
    styles: ['Formal wear'],
    town: 'Bengaluru',
    seedSample: true,
  });
  assert.equal(starterProf.status, 201);
  const starterGarments = await req('GET', `/api/profiles/${starterProf.data.profile.id}/garments?style=Formal%20wear`);
  assert.ok(starterGarments.data.garments.length >= 3);
});

test('Full-Day Comfort & Commute Weather Intelligence: migration, hourly splits, fabrics, no-iron, scoring, search, export', async () => {
  // 1. Safe migration adds fabric & no_iron on a pre-existing legacy garments table without losing rows
  const { DatabaseSync } = await import('node:sqlite');
  const legacyDb = new DatabaseSync(':memory:');
  legacyDb.exec(`
    CREATE TABLE garments (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      sub_category TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'navy',
      secondary_color TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      style_tags_json TEXT NOT NULL DEFAULT '["Smart casual"]',
      seasons_json TEXT NOT NULL DEFAULT '["All season"]',
      formality INTEGER NOT NULL DEFAULT 2,
      warmth INTEGER NOT NULL DEFAULT 2,
      rain_safe INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'clean',
      image_path TEXT,
      wear_count INTEGER NOT NULL DEFAULT 0,
      last_worn_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    INSERT INTO garments (id, profile_id, name, category, created_at) VALUES ('leg_1', 'p1', 'Legacy Shirt', 'top', '2026-01-01');
  `);
  const { initSchema } = await import('../src/db.js');
  initSchema(legacyDb);
  const cols = legacyDb.prepare('PRAGMA table_info(garments)').all().map((c) => c.name);
  assert.ok(cols.includes('fabric'));
  assert.ok(cols.includes('no_iron'));
  const legacyRow = legacyDb.prepare('SELECT name, fabric, no_iron FROM garments WHERE id = ?').get('leg_1');
  assert.equal(legacyRow.name, 'Legacy Shirt');
  assert.equal(legacyRow.fabric, null);
  assert.equal(legacyRow.no_iron, 0);
  legacyDb.close();

  // 2. Open-Meteo hourly forecast splits + helper flags
  const hourly = {
    time: Array.from({ length: 24 }, (_, h) => `2026-12-29T${String(h).padStart(2, '0')}:00`),
    temperature_2m: Array.from({ length: 24 }, (_, h) => (h === 8 ? 20 : h === 14 ? 34 : h === 15 ? 32 : h === 17 ? 26 : 23)),
    precipitation_probability: Array.from({ length: 24 }, (_, h) => (h === 8 ? 10 : h === 14 ? 15 : h === 17 ? 65 : 5)),
    weather_code: Array.from({ length: 24 }, (_, h) => (h === 17 ? 61 : 0)),
  };
  const splitRes = buildDaySplitsFromHourly(hourly);
  assert.equal(splitRes.day_splits.morning.temp, 20);
  assert.equal(splitRes.day_splits.afternoon.temp, 34);
  assert.equal(splitRes.day_splits.evening.rainChance, 65);
  assert.equal(splitRes.hotAfternoon, true);
  assert.equal(splitRes.tempSwing, true);
  assert.equal(splitRes.morningRain, false);
  assert.equal(splitRes.eveningCommuteRain, true);

  // Offline / missing hourly returns null day_splits cleanly
  const offlineRes = buildDaySplitsFromHourly(null);
  assert.equal(offlineRes.day_splits, null);
  assert.equal(offlineRes.hotAfternoon, false);

  // 3. Auto-tagging infers fabric & noIron
  assert.deepEqual(FABRIC_OPTIONS, ['Cotton', 'Jean', 'Linen', 'Denim', 'Synthetic', 'Wool', 'Blend']);
  assert.deepEqual(SIMPLE_CATEGORY_OPTIONS.map((c) => c.label), ['Shirt', 'T-Shirt', 'Pant', 'Shoes']);
  assert.deepEqual(SIMPLE_FABRIC_OPTIONS, ['Cotton', 'Jean']);
  assert.equal(getDefaultStyleAndFormality('top', 'Cotton').label, 'Formal');
  assert.equal(getDefaultStyleAndFormality('tshirt', 'Cotton').label, 'Casual');
  assert.equal(getDefaultStyleAndFormality('bottom', 'Cotton').label, 'Formal');
  assert.equal(getDefaultStyleAndFormality('bottom', 'Jean').label, 'Casual');
  assert.equal(getDefaultStyleAndFormality('bottom', 'Denim').label, 'Casual');
  assert.equal(getDefaultStyleAndFormality('shoes', 'Formal').label, 'Formal');
  assert.equal(getDefaultStyleAndFormality('shoes', 'Casual').label, 'Casual');
  assert.equal(inferGarmentMetadata('White Oxford Cotton Shirt').fabric, 'Cotton');
  assert.equal(inferGarmentMetadata('Breezy Beige Linen Shirt').fabric, 'Linen');
  assert.equal(inferGarmentMetadata('Dark Selvedge Jeans').fabric, 'Denim');
  assert.equal(inferGarmentMetadata('Poly Nylon Windbreaker').fabric, 'Synthetic');
  assert.equal(inferGarmentMetadata('Wrinkle-free No-Iron Shirt').noIron, true);

  // 4. Outfit scoring: hot afternoon + evening commute rain boosts cotton/linen over synthetic + picks rain-safe shoes
  const hotRainWeather = {
    tempMin: 20,
    tempMax: 34,
    isWet: true,
    hotAfternoon: true,
    tempSwing: true,
    morningRain: false,
    eveningCommuteRain: true,
    day_splits: splitRes.day_splits,
  };
  const testGarments = [
    { id: 't_syn', name: 'Synthetic Poly Top', category: 'top', subCategory: 'shirt', color: 'navy', fabric: 'Synthetic', noIron: true, warmth: 2, formality: 2, rainSafe: false, status: 'clean', styleTags: ['Smart casual'] },
    { id: 't_cot', name: 'Light Cotton Shirt', category: 'top', subCategory: 'shirt', color: 'white', fabric: 'Cotton', noIron: false, warmth: 1, formality: 2, rainSafe: false, status: 'clean', styleTags: ['Smart casual'] },
    { id: 'b_chi', name: 'Taupe Cotton Chinos', category: 'bottom', subCategory: 'chinos', color: 'taupe', fabric: 'Cotton', noIron: true, warmth: 1, formality: 2, rainSafe: false, status: 'clean', styleTags: ['Smart casual'] },
    { id: 's_wht', name: 'White Sneakers', category: 'shoes', subCategory: 'sneakers', color: 'white', fabric: null, noIron: true, warmth: 1, formality: 2, rainSafe: false, status: 'clean', styleTags: ['Minimal'] },
    { id: 's_rain', name: 'Rain-safe Boots', category: 'shoes', subCategory: 'boots', color: 'brown', fabric: null, noIron: true, warmth: 2, formality: 3, rainSafe: true, status: 'clean', styleTags: ['Classic'] },
  ];
  const hotPick = generateOutfits({ garments: testGarments, profile: { styles: ['Smart casual'], learned: {} }, weather: hotRainWeather, count: 1 })[0];
  assert.ok(hotPick.garmentIds.includes('t_cot'), 'Expected breathable cotton shirt over synthetic');
  assert.ok(hotPick.garmentIds.includes('s_rain'), 'Expected rain-safe boots for 5 PM commute rain');
  assert.ok(hotPick.rationale.toLowerCase().includes('5 pm commute'));

  // No-iron NLP prompt parser & scoring
  const quickIntent = parsePromptIntent('Quick no-iron outfit, running late');
  assert.equal(quickIntent.preferNoIron, true);
  const quickPick = generateOutfits({ garments: testGarments, profile: { styles: ['Smart casual'], learned: {} }, weather: { tempMin: 18, tempMax: 23, isWet: false }, intent: quickIntent, count: 1 })[0];
  assert.ok(quickPick.garmentIds.includes('t_syn') || quickPick.garments.some((g) => g.noIron));

  // 5. End-to-end API: demo seed enrichment, CRUD, fabric/noIron search & filter, export
  await ensureDemoComfortSeed(store);
  const demo = await req('POST', '/api/auth/demo');
  const arjunId = demo.data.profiles.find((p) => p.name === 'Arjun').id;

  const cottonRes = await req('GET', `/api/profiles/${arjunId}/garments?q=cotton`);
  assert.equal(cottonRes.status, 200);
  assert.ok(cottonRes.data.garments.length >= 4);

  const noIronRes = await req('GET', `/api/profiles/${arjunId}/garments?q=no%20iron`);
  assert.equal(noIronRes.status, 200);
  assert.ok(noIronRes.data.garments.length >= 5);

  const filterRes = await req('GET', `/api/profiles/${arjunId}/garments?fabric=Linen&noIron=false`);
  assert.equal(filterRes.status, 200);
  assert.ok(filterRes.data.garments.some((g) => g.name.toLowerCase().includes('linen')));

  // Create + edit fabric & noIron + clear fabric to null
  const created = await req('POST', `/api/profiles/${arjunId}/garments`, {
    name: 'Test Breeze Shirt',
    category: 'top',
    color: 'white',
    fabric: 'Linen',
    no_iron: true,
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.garment.fabric, 'Linen');
  assert.equal(created.data.garment.noIron, true);

  const patched = await req('PATCH', `/api/profiles/${arjunId}/garments/${created.data.garment.id}`, {
    fabric: null,
    noIron: false,
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.garment.fabric, null);
  assert.equal(patched.data.garment.noIron, false);

  // Check Stylist breathability/commute prompt & Export JSON
  const chatRes = await req('POST', `/api/profiles/${arjunId}/stylist`, {
    message: 'Breathable cotton outfit for a hot afternoon and rainy 5 PM commute',
  });
  assert.equal(chatRes.status, 200);
  const lastAi = chatRes.data.messages.filter((m) => m.role === 'assistant').pop();
  assert.ok(lastAi.content.toLowerCase().includes('cotton') || lastAi.content.toLowerCase().includes('breathable'));

  const exp = await req('GET', `/api/profiles/${arjunId}/export`);
  assert.equal(exp.status, 200);
  assert.ok(exp.data.garments.some((g) => g.fabric === 'Cotton' && typeof g.noIron === 'boolean'));

  // Replace garment photo via PATCH imageDataUrl (valid PNG accepted, fake payload rejected)
  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const badPhoto = await req('PATCH', `/api/profiles/${arjunId}/garments/${created.data.garment.id}`, {
    imageDataUrl: 'data:image/png;base64,bm90LWEtcmVhbC1wbmctZmlsZQ==',
  });
  assert.equal(badPhoto.status, 400);

  const photoRes = await req('PATCH', `/api/profiles/${arjunId}/garments/${created.data.garment.id}`, {
    imageDataUrl: validPng,
  });
  assert.equal(photoRes.status, 200);
  assert.ok(photoRes.data.garment.imagePath.startsWith('/uploads/'));

  const firstUploadFile = path.join(process.env.UPLOADS_DIR, path.basename(photoRes.data.garment.imagePath));
  assert.equal(fs.existsSync(firstUploadFile), true);

  const photoRes2 = await req('PATCH', `/api/profiles/${arjunId}/garments/${created.data.garment.id}`, {
    imageDataUrl: validPng,
  });
  assert.equal(photoRes2.status, 200);
  assert.notEqual(photoRes2.data.garment.imagePath, photoRes.data.garment.imagePath);
  assert.equal(fs.existsSync(firstUploadFile), false);

  // Cleanup test garment
  await req('DELETE', `/api/profiles/${arjunId}/garments/${created.data.garment.id}`);
});

test('Gemini photo color detection, editable custom colors, search & error redaction', async () => {
  const profilesRes = await req('GET', '/api/profiles');
  const arjunId = profilesRes.data.profiles.find((p) => p.name === 'Arjun').id;

  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  // Rejects fake payload
  const badAnalyze = await req('POST', `/api/profiles/${arjunId}/garments/analyze-photo`, {
    imageDataUrl: 'data:image/png;base64,bm90LWEtcmVhbC1wbmc=',
  });
  assert.equal(badAnalyze.status, 400);

  // Clean fallback when Gemini is not connected
  const notConn = await req('POST', `/api/profiles/${arjunId}/garments/analyze-photo`, {
    imageDataUrl: validPng,
  });
  assert.equal(notConn.status, 200);
  assert.equal(notConn.data.aiUsed, false);
  assert.equal(notConn.data.reason, 'not_connected');

  // Unit test Gemini Vision JSON parser + key redaction with mocked fetch
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '```json\n{"color":"Sage Green","secondaryColor":"Ivory","category":"top","fabric":"Linen","suggestedName":"Sage green linen shirt"}\n```',
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const parsed = await analyzeGarmentPhotoWithGemini({
      apiKey: 'AIzaTestSecretKey12345',
      model: 'gemini-2.5-flash',
      base64Data: validPng.split(',')[1],
      mimeType: 'image/png',
    });
    assert.equal(parsed.ok, true);
    assert.equal(parsed.detection.color, 'sage green');
    assert.equal(parsed.detection.secondaryColor, 'ivory');
    assert.equal(parsed.detection.category, 'top');
    assert.equal(parsed.detection.fabric, 'Linen');

    // Error text must redact API key
    globalThis.fetch = async () =>
      new Response('Bad key AIzaTestSecretKey12345 at ?key=AIzaTestSecretKey12345', { status: 403 });
    const fail = await analyzeGarmentPhotoWithGemini({
      apiKey: 'AIzaTestSecretKey12345',
      model: 'gemini-2.5-flash',
      base64Data: validPng.split(',')[1],
      mimeType: 'image/png',
    });
    assert.equal(fail.ok, false);
    assert.equal(fail.error.includes('AIzaTestSecretKey12345'), false);
  } finally {
    globalThis.fetch = origFetch;
  }

  // Arbitrary edited color name persists & is searchable
  assert.equal(normalizeColorName('  Dusty   Rose  '), 'dusty rose');
  assert.equal(resolveColorHex('sage green'), '#9aab94');
  assert.equal(resolveColorHex('deep burgundy'), '#6e2639');

  const gRes = await req('POST', `/api/profiles/${arjunId}/garments`, {
    name: 'Test Custom Colour Shirt',
    category: 'top',
    color: 'sage green',
    secondaryColor: 'ivory',
    fabric: 'Linen',
  });
  assert.equal(gRes.status, 201);
  assert.equal(gRes.data.garment.color, 'sage green');
  assert.equal(gRes.data.garment.secondaryColor, 'ivory');

  const qSage = await req('GET', `/api/profiles/${arjunId}/garments?q=sage%20green`);
  assert.equal(qSage.data.garments.some((g) => g.id === gRes.data.garment.id), true);
  const qIvory = await req('GET', `/api/profiles/${arjunId}/garments?q=ivory`);
  assert.equal(qIvory.data.garments.some((g) => g.id === gRes.data.garment.id), true);

  await req('DELETE', `/api/profiles/${arjunId}/garments/${gRes.data.garment.id}`);
});

test('Desktop <-> Phone Capture Companion: sessions, token hashing, upload-only scope, SSE events, revocation & CORS', async () => {
  const lans = getLanAddresses(4000);
  assert.equal(Array.isArray(lans), true);

  const profilesRes = await req('GET', '/api/profiles');
  const arjunId = profilesRes.data.profiles.find((p) => p.name === 'Arjun').id;

  // Create capture session
  const createRes = await req('POST', '/api/capture-sessions', { profileId: arjunId });
  assert.equal(createRes.status, 201);
  const { sessionId, token, expiresAt, lanUrls, recommendedUrl } = createRes.data;
  assert.ok(sessionId && token && expiresAt && recommendedUrl.includes(`/capture/${token}`));
  assert.ok(Array.isArray(lanUrls) && lanUrls.length >= 1);

  // Confirm raw token is NOT stored in SQLite (only token_hash)
  const storedRow = getDb().prepare('SELECT token_hash, status FROM capture_sessions WHERE id = ?').get(sessionId);
  assert.ok(storedRow);
  assert.notEqual(storedRow.token_hash, token);
  assert.equal(storedRow.token_hash.length, 64);

  // Check SSE stream receives phone_connected + garment_added + session_closed
  const sseAbort = new AbortController();
  const sseRes = await fetch(`${baseUrl}/api/capture-sessions/${sessionId}/events`, {
    headers: { Cookie: cookieHeader },
    signal: sseAbort.signal,
  });
  assert.equal(sseRes.status, 200);
  assert.ok(sseRes.headers.get('content-type')?.includes('text/event-stream'));

  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  let sseBuffer = '';
  const readUntil = async (marker) => {
    const deadline = Date.now() + 4000;
    while (!sseBuffer.includes(marker) && Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
    }
    return sseBuffer.includes(marker);
  };

  assert.equal(await readUntil('event: ready'), true);

  // Phone opens status endpoint (no cookie!) — returns only minimal upload metadata
  const statusRes = await fetch(`${baseUrl}/api/capture/${token}/status`);
  assert.equal(statusRes.status, 200);
  const statusData = await statusRes.json();
  assert.equal(statusData.profileName, 'Arjun');
  assert.equal(statusData.photoCount, 0);
  assert.equal('email' in statusData, false);
  assert.equal('apiKey' in statusData, false);
  assert.equal('garments' in statusData, false);

  assert.equal(await readUntil('event: phone_connected'), true);

  // Fake image payload rejected with 400
  const badUpload = await fetch(`${baseUrl}/api/capture/${token}/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageDataUrl: 'data:image/png;base64,ZmFrZQ==' }),
  });
  assert.equal(badUpload.status, 400);

  // Valid PNG upload succeeds, persists in SQLite, pushes garment_added over SSE
  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const upRes = await fetch(`${baseUrl}/api/capture/${token}/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageDataUrl: validPng,
      name: 'Phone Forest Shirt',
      category: 'top',
      colour: 'forest green',
      fabric: 'Linen',
    }),
  });
  assert.equal(upRes.status, 201);
  const upData = await upRes.json();
  assert.equal(upData.garment.color, 'forest green');
  assert.equal(upData.garment.fabric, 'Linen');
  assert.equal(upData.photoCount, 1);
  assert.ok(upData.garment.imagePath.startsWith('/uploads/'));

  assert.equal(await readUntil('event: garment_added'), true);

  // CORS rejects untrusted third-party origin
  const evilCors = await fetch(`${baseUrl}/api/capture/${token}/status`, {
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(evilCors.headers.get('access-control-allow-origin'), null);

  // Desktop disconnects session -> token revoked & blocked with 403
  const delRes = await req('DELETE', `/api/capture-sessions/${sessionId}`);
  assert.equal(delRes.status, 200);
  assert.equal(await readUntil('event: session_closed'), true);
  sseAbort.abort();

  const blockedUpload = await fetch(`${baseUrl}/api/capture/${token}/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageDataUrl: validPng }),
  });
  assert.equal(blockedUpload.status, 403);

  // Phone-side disconnect also revokes a new session immediately
  const s2 = await req('POST', '/api/capture-sessions', { profileId: arjunId });
  const closePhone = await fetch(`${baseUrl}/api/capture/${s2.data.token}/close`, { method: 'POST' });
  assert.equal(closePhone.status, 200);
  const blockedStatus = await fetch(`${baseUrl}/api/capture/${s2.data.token}/status`);
  assert.equal(blockedStatus.status, 403);

  // Cleanup test garment
  await req('DELETE', `/api/profiles/${arjunId}/garments/${upData.garment.id}`);
});

test('CIEDE2000 perceptual color & center-torso segmentation resist grey/olive background bias', async () => {
  // Confirm CIEDE2000 perceptual distance sanity
  assert.equal(deltaE2000(rgbToLab(240, 192, 162), rgbToLab(240, 192, 162)), 0);
  assert.equal(nearestPerceptualColor(240, 192, 162), 'peach');
  assert.equal(nearestPerceptualColor(239, 229, 208), 'cream');
  assert.equal(nearestPerceptualColor(240, 205, 214), 'light pink');
  assert.equal(nearestPerceptualColor(154, 171, 148), 'sage green');
  assert.equal(nearestPerceptualColor(169, 214, 189), 'mint green');

  // Verify Gemini Vision prompt explicitly handles patterns & ignores backgrounds + has 800 token budget
  const origFetch = globalThis.fetch;
  let capturedBody = null;
  try {
    globalThis.fetch = async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: '{"thought":true}', thought: true },
                  {
                    text: JSON.stringify({
                      color: 'off-white',
                      secondaryColor: 'charcoal',
                      pattern: 'striped',
                      category: 'top',
                      fabric: 'Cotton',
                      suggestedName: 'Off-white striped shirt',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };
    const res = await analyzeGarmentPhotoWithGemini({
      apiKey: 'AIzaUnitTest123456',
      model: 'gemini-2.5-flash',
      base64Data: 'AAAA',
      mimeType: 'image/png',
    });
    assert.equal(res.ok, true);
    assert.equal(res.detection.color, 'off-white');
    assert.equal(res.detection.secondaryColor, 'charcoal');
    assert.equal(res.detection.pattern, 'striped');
    assert.equal(res.detection.suggestedName, 'Off-white striped shirt');
    assert.ok(capturedBody.generationConfig.maxOutputTokens >= 800);
    assert.ok(capturedBody.contents[0].parts[0].text.toLowerCase().includes('do not default to "grey"'));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Tomorrow picker & endpoints: clean-only, Shirt+Pant, Formal/Casual rule, avoids Today, shuffle & save', async () => {
  const sampleGarments = [
    { id: 's1', name: 'Cream Shirt', category: 'top', color: 'cream', fabric: 'Cotton', status: 'clean', wearCount: 1 },
    { id: 's2', name: 'Light Grey Shirt', category: 'top', color: 'light grey', fabric: 'Cotton', status: 'laundry', wearCount: 0 },
    { id: 'p1', name: 'Black Cotton Pant', category: 'bottom', color: 'black', fabric: 'Cotton', status: 'clean', wearCount: 1 },
    { id: 'p2', name: 'Grey Jean', category: 'bottom', color: 'grey', fabric: 'Jean', status: 'clean', wearCount: 1 },
    { id: 'p3', name: 'Dirty Pant', category: 'bottom', color: 'navy', fabric: 'Cotton', status: 'laundry', wearCount: 0 },
    { id: 'f1', name: 'Black Formal Shoe', category: 'shoes', color: 'black', styleTags: ['Formal wear'], formality: 3, status: 'clean', wearCount: 0 },
    { id: 'c1', name: 'Brown & Tan Casual Sneaker', category: 'shoes', color: 'brown', styleTags: ['Smart casual'], formality: 1, status: 'clean', wearCount: 0 },
    { id: 'c2', name: 'Navy Blue Slip-On Casual Shoe', category: 'shoes', color: 'navy blue', styleTags: ['Smart casual'], formality: 1, status: 'clean', wearCount: 0 },
  ];

  // Thursday (2026-12-31) -> Casual Day: MUST pick Jean pant (p2) + Casual shoe, ignoring laundry (s2, p3)
  const pick = pickTomorrowPair({ garments: sampleGarments, todayIds: ['s1', 'p1'], targetDate: '2026-12-31' });
  assert.equal(pick.shirt.id, 's1');
  assert.equal(pick.pant.id, 'p2');
  assert.equal(pick.styleLabel, 'Casual');
  assert.ok(['c1', 'c2'].includes(pick.shoe?.id), 'Thursday Casual Jean outfit must pair with a Casual shoe');

  // Non-Thursday (2026-12-30 Wednesday) -> Formal Day: MUST exclude Jean pant (p2) and pick Cotton pant (p1) + Formal shoe (f1)
  const pickFormal = pickTomorrowPair({ garments: sampleGarments, todayIds: ['s1', 'p2'], targetDate: '2026-12-30' });
  assert.equal(pickFormal.shirt.id, 's1');
  assert.equal(pickFormal.pant.id, 'p1');
  assert.equal(pickFormal.styleLabel, 'Formal');
  assert.equal(pickFormal.shoe?.id, 'f1', 'Non-Thursday Formal Cotton outfit must pair with Black Formal Shoe');

  // End-to-end API endpoints
  const profilesRes = await req('GET', '/api/profiles');
  const arjunId = profilesRes.data.profiles.find((p) => p.name === 'Arjun').id;

  const t1 = await req('GET', `/api/profiles/${arjunId}/tomorrow`);
  assert.equal(t1.status, 200);
  assert.ok(t1.data.tomorrow.shirt && t1.data.tomorrow.pant);
  assert.equal(t1.data.tomorrow.shirt.status, 'clean');
  assert.equal(t1.data.tomorrow.pant.status, 'clean');

  const shuffled = await req('POST', `/api/profiles/${arjunId}/tomorrow/shuffle`);
  assert.equal(shuffled.status, 200);
  assert.ok(shuffled.data.tomorrow.shirt && shuffled.data.tomorrow.pant);

  const saved = await req('POST', `/api/profiles/${arjunId}/tomorrow/save`, {
    garmentIds: shuffled.data.tomorrow.garmentIds,
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.tomorrow.status, 'saved');

  // Reloading GET /tomorrow keeps the saved pair locked in
  const reloaded = await req('GET', `/api/profiles/${arjunId}/tomorrow`);
  assert.equal(reloaded.status, 200);
  assert.equal(reloaded.data.tomorrow.status, 'saved');
  assert.deepEqual(reloaded.data.tomorrow.garmentIds, shuffled.data.tomorrow.garmentIds);

  // Shirt + Pant ONLY closet (0 shoes, 0 outer) must generate complete pair with NO missing shoes warning
  const minimalPicks = generateOutfits({
    garments: [
      { id: 'sh1', name: 'Cream Shirt', category: 'top', color: 'cream', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
      { id: 'pt1', name: 'Black Pant', category: 'bottom', color: 'black', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
    ],
    profile: { styles: ['Formal wear'], learned: { likes: {}, dislikes: {} } },
    weather: { tempMin: 18, tempMax: 28, isWet: true, summary: 'wet' },
    count: 1,
  });
  assert.equal(minimalPicks.length, 1);
  assert.deepEqual(minimalPicks[0].garmentIds.sort(), ['pt1', 'sh1']);
  assert.deepEqual(minimalPicks[0].missingItems, []);

  // Auto-heal stale empty daily_outfits row when profile already has clean garments
  const todayStr = new Date().toISOString().slice(0, 10);
  const newProf = await req('POST', '/api/profiles', { name: 'ShirtPantOnly', wearType: 'Menswear', styles: ['Formal wear'], town: 'Chennai' });
  assert.equal(newProf.status, 201);
  const spId = newProf.data.profile.id;
  const emptyToday = await req('GET', `/api/profiles/${spId}/today`);
  assert.equal(emptyToday.data.outfit.garmentIds.length, 0);
  assert.deepEqual(emptyToday.data.outfit.missingItems, ['Shirt', 'Pant']);

  await req('POST', `/api/profiles/${spId}/garments`, { name: 'White Shirt', category: 'top', color: 'white', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${spId}/garments`, { name: 'Charcoal Pant', category: 'bottom', color: 'charcoal', fabric: 'Cotton' });

  const healedToday = await req('GET', `/api/profiles/${spId}/today`);
  assert.equal(healedToday.status, 200);
  assert.equal(healedToday.data.outfit.garmentIds.length, 2);
  assert.deepEqual(healedToday.data.outfit.missingItems, []);
  await req('DELETE', `/api/profiles/${spId}`);
  void todayStr;
});

test('Another outfit rotates BOTH Shirt & Pant and Gemini contrast picker validates IDs', async () => {
  const shirts = [
    { id: 'sh_a', name: 'Cream Shirt', category: 'top', color: 'cream', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
    { id: 'sh_b', name: 'Sage Green Shirt', category: 'top', color: 'sage green', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
  ];
  const pants = [
    { id: 'pt_a', name: 'Black Pant', category: 'bottom', color: 'black', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
    { id: 'pt_b', name: 'Beige Pant', category: 'bottom', color: 'beige', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
  ];
  const next = generateOutfits({
    garments: [...shirts, ...pants],
    profile: { styles: ['Formal wear'], learned: { likes: {}, dislikes: {} } },
    weather: { tempMin: 20, tempMax: 28, isWet: false, summary: 'warm' },
    excludeCombos: [['sh_a', 'pt_a']],
    count: 1,
    randomize: true,
  })[0];
  assert.ok(next.garmentIds.includes('sh_b'), `Expected shirt to rotate, got ${next.garmentIds}`);
  assert.ok(next.garmentIds.includes('pt_b'), `Expected pant to rotate, got ${next.garmentIds}`);

  // Gemini contrast picker: skips thought part, validates IDs, rejects repeated pant
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'thinking...', thought: true },
                  { text: '{"shirtId":"sh_b","pantId":"pt_b","rationale":"Sage green over beige creates a calm tonal formal contrast."}' },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const aiPick = await pickContrastOutfitWithGemini({
      apiKey: 'AIzaUnitTest123456',
      model: 'gemini-2.5-flash',
      shirts,
      pants,
      prevIds: ['sh_a', 'pt_a'],
    });
    assert.equal(aiPick.shirtId, 'sh_b');
    assert.equal(aiPick.pantId, 'pt_b');
    assert.ok(aiPick.rationale.includes('contrast'));

    // Reject if Gemini repeats previous pant when unpinned alternatives exist
    const aiRepeat = await pickContrastOutfitWithGemini({
      apiKey: 'AIzaUnitTest123456',
      model: 'gemini-2.5-flash',
      shirts,
      pants,
      prevIds: ['sh_a', 'pt_b'],
    });
    assert.equal(aiRepeat, null);
  } finally {
    globalThis.fetch = origFetch;
  }

  // Full 7-day schedule check:
  // - Sun/Mon/Tue/Wed: Cotton Shirt + Cotton Pant + Black Formal Shoe (NO Jeans, NO T-Shirts)
  // - Thu: Cotton Shirt + Jean Pant + Casual Shoe (NO T-Shirts)
  // - Fri: Midnight Blue T-Shirt + Jean Pant + Casual Shoe
  // - Sat: Burgundy T-Shirt + Jean Pant + Casual Shoe
  const mixGarments = [
    { id: 'sh1', name: 'Off-White Shirt', category: 'top', color: 'off-white', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
    { id: 'sh2', name: 'Cream Shirt', category: 'top', color: 'cream', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
    { id: 'ts_fri', name: 'Midnight Blue T-Shirt', category: 'tshirt', subCategory: 'friday', color: 'midnight blue', fabric: 'Cotton', status: 'clean', styleTags: ['Smart casual'], formality: 1, warmth: 1, wearCount: 0 },
    { id: 'ts_sat', name: 'Burgundy T-Shirt', category: 'tshirt', subCategory: 'saturday', color: 'burgundy', fabric: 'Cotton', status: 'clean', styleTags: ['Smart casual'], formality: 1, warmth: 1, wearCount: 0 },
    { id: 'pt_cot1', name: 'Black Cotton', category: 'bottom', color: 'black', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
    { id: 'pt_cot2', name: 'Charcoal Cotton', category: 'bottom', color: 'charcoal', fabric: 'Cotton', status: 'clean', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
    { id: 'pt_jn1', name: 'Blue Jean', category: 'bottom', color: 'blue', fabric: 'Jean', status: 'clean', styleTags: ['Smart casual'], formality: 1, warmth: 2, wearCount: 0 },
    { id: 'pt_jn2', name: 'Light Blue Jean', category: 'bottom', color: 'light blue', fabric: 'Jean', status: 'clean', styleTags: ['Smart casual'], formality: 1, warmth: 2, wearCount: 0 },
    { id: 'shoe_f', name: 'Black Formal Shoe', category: 'shoes', color: 'black', styleTags: ['Formal wear'], formality: 3, warmth: 1, wearCount: 0 },
    { id: 'shoe_c1', name: 'Brown & Tan Sneaker', category: 'shoes', color: 'brown', styleTags: ['Smart casual'], formality: 1, warmth: 1, wearCount: 0 },
    { id: 'shoe_c2', name: 'Navy Blue Slip-On', category: 'shoes', color: 'navy blue', styleTags: ['Smart casual'], formality: 1, warmth: 1, wearCount: 0 },
  ];
  const formalProfile = { styles: ['Formal wear'], learned: { likes: {}, dislikes: {} } };
  const hotWeather = { tempMin: 24, tempMax: 33, hotAfternoon: true, isWet: false, summary: 'hot' };

  // Sun/Mon/Tue/Wed MUST exclude Jeans & T-Shirts and pick Cotton + Black Formal Shoe
  for (const dateStr of ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30']) {
    const pick = generateOutfits({
      garments: mixGarments,
      profile: formalProfile,
      weather: hotWeather,
      excludeCombos: [['sh1', 'pt_cot1', 'shoe_f']],
      count: 1,
      randomize: true,
      targetDate: dateStr,
    })[0];
    assert.ok(!pick.garmentIds.includes('pt_jn1') && !pick.garmentIds.includes('pt_jn2'), `Formal day ${dateStr} must NEVER pick Jean pant: ${pick.garmentIds}`);
    assert.ok(!pick.garmentIds.includes('ts_fri') && !pick.garmentIds.includes('ts_sat'), `Formal day ${dateStr} must NEVER pick T-Shirt: ${pick.garmentIds}`);
    assert.ok(pick.garmentIds.includes('shoe_f'), `Formal day ${dateStr} must pick Black Formal Shoe: ${pick.garmentIds}`);
  }

  // Thursday (2026-12-31): Cotton Shirt (NO T-Shirt) + Jean pant + alternating Casual shoes
  const thuHist = [];
  const thu1 = generateOutfits({ garments: mixGarments, profile: formalProfile, weather: hotWeather, excludeCombos: thuHist, count: 1, randomize: true, targetDate: '2026-12-31' })[0];
  assert.ok(!thu1.garmentIds.includes('ts_fri') && !thu1.garmentIds.includes('ts_sat'), 'Thursday must use Shirt, not T-Shirt');
  assert.ok(thu1.garmentIds.includes('pt_jn1') || thu1.garmentIds.includes('pt_jn2'), `Thursday must pick Jean pant, got ${thu1.garmentIds}`);
  assert.ok(thu1.garmentIds.includes('shoe_c1') || thu1.garmentIds.includes('shoe_c2'), `Thursday must pick Casual shoe, got ${thu1.garmentIds}`);
  const firstCasualShoe = thu1.garmentIds.find((id) => id === 'shoe_c1' || id === 'shoe_c2');
  thuHist.push(thu1.garmentIds);

  const thu2 = generateOutfits({ garments: mixGarments, profile: formalProfile, weather: hotWeather, excludeCombos: thuHist, count: 1, randomize: true, targetDate: '2026-12-31' })[0];
  const secondCasualShoe = thu2.garmentIds.find((id) => id === 'shoe_c1' || id === 'shoe_c2');
  assert.ok(secondCasualShoe && secondCasualShoe !== firstCasualShoe, `Thursday shuffle must alternate Casual shoes (${firstCasualShoe} vs ${secondCasualShoe})`);

  // Friday (2027-01-01): Midnight Blue T-Shirt ONLY + Jean pant + Casual shoe
  const fri = generateOutfits({ garments: mixGarments, profile: formalProfile, weather: hotWeather, count: 1, randomize: true, targetDate: '2027-01-01' })[0];
  assert.ok(fri.garmentIds.includes('ts_fri'), `Friday must pick Midnight Blue T-Shirt, got ${fri.garmentIds}`);
  assert.ok(!fri.garmentIds.includes('ts_sat'), 'Friday must never pick Burgundy T-Shirt');
  assert.ok(fri.garmentIds.includes('pt_jn1') || fri.garmentIds.includes('pt_jn2'), `Friday must pair Jean pant, got ${fri.garmentIds}`);
  assert.ok(fri.garmentIds.includes('shoe_c1') || fri.garmentIds.includes('shoe_c2'), `Friday must pair Casual shoe, got ${fri.garmentIds}`);

  // Saturday (2027-01-02): Burgundy Polo T-Shirt ONLY + any clean Pant (Jean or Cotton) + Casual shoe
  const sat = generateOutfits({ garments: mixGarments, profile: formalProfile, weather: hotWeather, count: 1, randomize: true, targetDate: '2027-01-02' })[0];
  assert.ok(sat.garmentIds.includes('ts_sat'), `Saturday must pick Burgundy Polo T-Shirt, got ${sat.garmentIds}`);
  assert.ok(!sat.garmentIds.includes('ts_fri'), 'Saturday must never pick Midnight Blue Polo T-Shirt');
  assert.ok(sat.garmentIds.some((id) => ['pt_jn1', 'pt_jn2', 'pt_cot1', 'pt_cot2'].includes(id)), `Saturday must pick a clean pant, got ${sat.garmentIds}`);
  assert.ok(sat.garmentIds.includes('shoe_c1') || sat.garmentIds.includes('shoe_c2'), `Saturday must pair Casual shoe, got ${sat.garmentIds}`);
});

test('AI model sanitizer & Calendar plan API: auto-fill, shuffle, lock/unlock, no back-to-back repeats', async () => {
  assert.equal(sanitizeModelName('gemini', 'Gemini API Key'), 'gemini-3.1-flash-lite');
  assert.equal(sanitizeModelName('gemini', 'gemini-2.5-flash'), 'gemini-3.1-flash-lite');
  assert.equal(sanitizeModelName('gemini', 'gemini-3.1-flash-lite'), 'gemini-3.1-flash-lite');
  assert.equal(typeof planCalendarWithGemini, 'function');

  const prof = await req('POST', '/api/profiles', { name: 'CalTest', wearType: 'Menswear', styles: ['Formal wear'], town: 'Coimbatore' });
  assert.equal(prof.status, 201);
  const pid = prof.data.profile.id;
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'White Shirt', category: 'top', color: 'white', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Cream Shirt', category: 'top', color: 'cream', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Black Cotton', category: 'bottom', color: 'black', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Charcoal Cotton', category: 'bottom', color: 'charcoal', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Blue Jean', category: 'bottom', color: 'blue', fabric: 'Jean' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Midnight Blue Polo T-Shirt', category: 'tshirt', subCategory: 'friday', color: 'midnight blue', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Burgundy Polo T-Shirt', category: 'tshirt', subCategory: 'saturday', color: 'burgundy', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Black Formal Shoe', category: 'shoes', color: 'black', formality: 3, styleTags: ['Formal wear'] });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Brown & Tan Sneaker', category: 'shoes', color: 'brown', formality: 1, styleTags: ['Smart casual'] });

  const fill = await req('POST', `/api/profiles/${pid}/calendar/plan/auto-fill`, { start: '2026-12-28', days: 7 }, { 'X-Local-Date': '2026-12-28' });
  assert.equal(fill.status, 200);
  // Sunday (2027-01-03) is a holiday and skipped during auto-fill -> 6 working days planned
  assert.equal(fill.data.filledCount, 6);
  const byDate = new Map(fill.data.days.map((d) => [d.date, d]));
  assert.equal(byDate.get('2026-12-28').styleLabel, 'Formal');
  assert.equal(byDate.get('2026-12-31').pant.fabric, 'Jean');
  assert.equal(byDate.get('2027-01-01').top.name, 'Midnight Blue Polo T-Shirt');
  assert.equal(byDate.get('2027-01-02').top.name, 'Burgundy Polo T-Shirt');
  assert.equal(byDate.get('2027-01-03').isHoliday, true);
  assert.equal(byDate.get('2027-01-03').styleLabel, 'Holiday');

  // Lock in Thursday, confirm re-running auto-fill preserves locked day (5 remaining working days)
  const lockRes = await req('POST', `/api/profiles/${pid}/calendar/plan/2026-12-31/save`, { locked: true }, { 'X-Local-Date': '2026-12-28' });
  assert.equal(lockRes.status, 200);
  assert.equal(lockRes.data.day.status, 'saved');
  const lockedIds = lockRes.data.day.garmentIds;

  const refill = await req('POST', `/api/profiles/${pid}/calendar/plan/auto-fill`, { start: '2026-12-28', days: 7, overwriteSaved: false }, { 'X-Local-Date': '2026-12-28' });
  assert.equal(refill.status, 200);
  assert.equal(refill.data.filledCount, 5);
  assert.deepEqual(refill.data.days.find((d) => d.date === '2026-12-31').garmentIds, lockedIds);

  // Shuffle single date
  const shuf = await req('POST', `/api/profiles/${pid}/calendar/plan/2026-12-28/shuffle`, undefined, { 'X-Local-Date': '2026-12-28' });
  assert.equal(shuf.status, 200);
  assert.equal(shuf.data.day.styleLabel, 'Formal');

  await req('DELETE', `/api/profiles/${pid}`);
});

test('Functional audit regressions: Tomorrow essentials, Today undo/regenerate, Sunday guard, past-date guard, shoe fabric/style, 32C sun threshold', async () => {
  // 1. Weather essentials 32C threshold (not triggered at 30C)
  const warm30 = buildWeatherEssentials({ tempMin: 24, tempMax: 30, hotAfternoon: true, isWet: false, day_splits: { morning: { temp: 24, rainChance: 0 }, afternoon: { temp: 30, rainChance: 0 }, evening: { temp: 27, rainChance: 0 } } });
  assert.ok(!warm30.some((e) => e.kind === 'sun'), '30C should not trigger Sunglasses & water');
  const hot32 = buildWeatherEssentials({ tempMin: 24, tempMax: 32, hotAfternoon: true, isWet: false, day_splits: { morning: { temp: 24, rainChance: 0 }, afternoon: { temp: 32, rainChance: 0 }, evening: { temp: 28, rainChance: 0 } } });
  assert.ok(hot32.some((e) => e.kind === 'sun'), '32C must trigger Sunglasses & water');

  // 2. Setup fresh profile with full Mon-Sat wardrobe
  await req('POST', '/api/auth/demo');
  const prof = await req('POST', '/api/profiles', { name: 'AuditReg', wearType: 'Menswear', styles: ['Formal wear'], town: 'Tiruppur' });
  assert.equal(prof.status, 201);
  const pid = prof.data.profile.id;

  const gShirt1 = await req('POST', `/api/profiles/${pid}/garments`, { name: 'White Cotton Shirt', category: 'top', color: 'white', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Sky Cotton Shirt', category: 'top', color: 'sky', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Black Cotton Pant', category: 'bottom', color: 'black', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Charcoal Cotton Pant', category: 'bottom', color: 'charcoal', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Indigo Jean Pant', category: 'bottom', color: 'indigo', fabric: 'Jean' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Black Formal Derby', category: 'shoes', color: 'black', formality: 4, styleTags: ['Formal wear'] });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'White Casual Sneaker', category: 'shoes', color: 'white', formality: 2, styleTags: ['Casual'] });

  // 3. Today regenerate returns enriched weather & essentials
  const mondayHeaders = { 'X-Local-Date': '2026-12-28' };
  const todayRes = await req('GET', `/api/profiles/${pid}/today`, undefined, mondayHeaders);
  assert.equal(todayRes.status, 200);
  assert.equal(todayRes.data.outfit.date, '2026-12-28');
  const regenRes = await req('POST', `/api/profiles/${pid}/today/regenerate`, undefined, mondayHeaders);
  assert.equal(regenRes.status, 200);
  assert.ok(Array.isArray(regenRes.data.outfit.weather.essentials), 'Regenerate must include weather.essentials');
  assert.ok('source' in regenRes.data.outfit.weather, 'Regenerate must include enriched weather metadata');

  // 4. Today Wear -> Undo reverts wear_count and wear_history
  const wornIds = regenRes.data.outfit.garmentIds;
  const beforeList = await req('GET', `/api/profiles/${pid}/garments`);
  const beforeCounts = new Map(beforeList.data.garments.map((g) => [g.id, g.wearCount]));
  const wearRes = await req('POST', `/api/profiles/${pid}/today/wear`, undefined, mondayHeaders);
  assert.equal(wearRes.status, 200);
  assert.equal(wearRes.data.outfit.status, 'worn');
  const histAfterWear = await store.getWearHistory(pid);
  assert.equal(histAfterWear.length, 1);

  const undoRes = await req('POST', `/api/profiles/${pid}/today/undo`, undefined, mondayHeaders);
  assert.equal(undoRes.status, 200);
  assert.equal(undoRes.data.outfit.status, 'suggested');
  const afterUndoList = await req('GET', `/api/profiles/${pid}/garments`);
  for (const gid of wornIds) {
    const g = afterUndoList.data.garments.find((item) => item.id === gid);
    assert.equal(g.wearCount, beforeCounts.get(gid), `Undo must revert wearCount for ${gid}`);
  }
  const histAfterUndo = await store.getWearHistory(pid);
  assert.equal(histAfterUndo.length, 0, 'Undo must remove today wear_history entry');

  // 5. Tomorrow shuffle & save preserve essentials and isHoliday
  const tomGet = await req('GET', `/api/profiles/${pid}/tomorrow`, undefined, mondayHeaders);
  assert.equal(tomGet.status, 200);
  assert.equal(tomGet.data.tomorrow.date, '2026-12-29');
  assert.ok(Array.isArray(tomGet.data.tomorrow.essentials));
  const tomShuf = await req('POST', `/api/profiles/${pid}/tomorrow/shuffle`, undefined, mondayHeaders);
  assert.equal(tomShuf.status, 200);
  assert.ok(Array.isArray(tomShuf.data.tomorrow.essentials), 'Tomorrow shuffle must preserve essentials');
  assert.equal(typeof tomShuf.data.tomorrow.isHoliday, 'boolean');
  const tomSave = await req('POST', `/api/profiles/${pid}/tomorrow/save`, {}, mondayHeaders);
  assert.equal(tomSave.status, 200);
  assert.equal(tomSave.data.tomorrow.status, 'saved');
  assert.ok(Array.isArray(tomSave.data.tomorrow.essentials), 'Tomorrow save must preserve essentials');
  assert.equal(typeof tomSave.data.tomorrow.isHoliday, 'boolean');

  // 6. Calendar Sunday holiday guard & past-date guard
  const sunShuf = await req('POST', `/api/profiles/${pid}/calendar/plan/2027-01-03/shuffle`, undefined, mondayHeaders);
  assert.equal(sunShuf.status, 400);
  const sunSave = await req('POST', `/api/profiles/${pid}/calendar/plan/2027-01-03/save`, { locked: true }, mondayHeaders);
  assert.equal(sunSave.status, 400);
  const pastFill = await req('POST', `/api/profiles/${pid}/calendar/plan/auto-fill`, { start: '2026-12-28', days: 7 }, { 'X-Local-Date': '2026-12-30' });
  assert.equal(pastFill.status, 200);
  // Dec 28 & 29 are past relative to Dec 30; Jan 3 is Sunday -> 4 upcoming days (Dec 30, 31, Jan 1, Jan 2)
  assert.equal(pastFill.data.filledCount, 4);

  // 7. Wardrobe PATCH to shoes clears fabric to null
  const patchToShoes = await req('PATCH', `/api/profiles/${pid}/garments/${gShirt1.data.garment.id}`, { category: 'shoes' });
  assert.equal(patchToShoes.status, 200);
  assert.equal(patchToShoes.data.garment.category, 'shoes');
  assert.equal(patchToShoes.data.garment.fabric, null);

  // 8. Phone Camera Companion: uploading shoes with shoeStyle stores null fabric and Casual style
  const capStart = await req('POST', '/api/capture-sessions', { profileId: pid });
  assert.equal(capStart.status, 201);
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const capUp = await req('POST', `/api/capture/${capStart.data.token}/upload`, {
    imageDataUrl: validPng,
    name: 'Tan Loafers',
    category: 'shoes',
    color: 'brown',
    shoeStyle: 'Casual',
  });
  assert.equal(capUp.status, 201);
  assert.equal(capUp.data.garment.fabric, null);
  assert.ok(capUp.data.garment.styleTags.includes('Casual'));
  const capRevoke = await req('DELETE', `/api/capture-sessions/${capStart.data.sessionId}`);
  assert.equal(capRevoke.status, 200);

  await req('DELETE', `/api/profiles/${pid}`);
});

test('Laundry regeneration for Today suggested outfit (while worn stays intact) and Day-2 forecast slicing', async () => {
  // (a) Today suggested regenerates when a garment is marked laundry; worn stays intact
  await createIsolatedUserSession(`laundry-${Date.now()}@example.com`, 'LaundryTester');
  const prof = await req('POST', '/api/profiles', { name: 'LaundryCase', wearType: 'Menswear', styles: ['Formal wear'], town: 'Coimbatore' });
  assert.equal(prof.status, 201);
  const pid = prof.data.profile.id;

  await req('POST', `/api/profiles/${pid}/garments`, { name: 'White Formal Shirt', category: 'top', color: 'white', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Blue Formal Shirt', category: 'top', color: 'light blue', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Black Formal Pant', category: 'bottom', color: 'black', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Charcoal Formal Pant', category: 'bottom', color: 'charcoal', fabric: 'Cotton' });
  await req('POST', `/api/profiles/${pid}/garments`, { name: 'Black Derby Shoe', category: 'shoes', color: 'black', formality: 4, styleTags: ['Formal wear'] });

  const mondayHeaders = { 'X-Local-Date': '2026-12-28' };
  const initialToday = await req('GET', `/api/profiles/${pid}/today`, undefined, mondayHeaders);
  assert.equal(initialToday.status, 200);
  assert.equal(initialToday.data.outfit.status, 'suggested');
  const initialShirt = initialToday.data.outfit.garments.find((g) => g.category === 'top');
  assert.ok(initialShirt, 'Initial Today outfit must include a shirt');

  // Mark suggested shirt as laundry -> next GET /today must regenerate with clean pieces
  const markDirty = await req('PATCH', `/api/profiles/${pid}/garments/${initialShirt.id}`, { status: 'laundry' });
  assert.equal(markDirty.status, 200);
  assert.equal(markDirty.data.garment.status, 'laundry');

  const regenToday = await req('GET', `/api/profiles/${pid}/today`, undefined, mondayHeaders);
  assert.equal(regenToday.status, 200);
  assert.equal(regenToday.data.outfit.status, 'suggested');
  assert.equal(regenToday.data.outfit.garmentIds.includes(initialShirt.id), false, 'Dirty shirt must be replaced in suggested outfit');
  assert.ok(regenToday.data.outfit.garments.every((g) => g.status === 'clean'), 'All pieces in regenerated Today outfit must be clean');

  // Mark Today outfit as worn, then move its shirt to laundry -> worn outfit must stay intact
  const wearRes = await req('POST', `/api/profiles/${pid}/today/wear`, undefined, mondayHeaders);
  assert.equal(wearRes.status, 200);
  assert.equal(wearRes.data.outfit.status, 'worn');
  const wornIds = [...wearRes.data.outfit.garmentIds];
  const wornShirt = wearRes.data.outfit.garments.find((g) => g.category === 'top');
  assert.ok(wornShirt);

  const markWornShirtDirty = await req('PATCH', `/api/profiles/${pid}/garments/${wornShirt.id}`, { status: 'laundry' });
  assert.equal(markWornShirtDirty.status, 200);

  const afterWornDirty = await req('GET', `/api/profiles/${pid}/today`, undefined, mondayHeaders);
  assert.equal(afterWornDirty.status, 200);
  assert.equal(afterWornDirty.data.outfit.status, 'worn');
  assert.deepEqual(afterWornDirty.data.outfit.garmentIds, wornIds, 'Worn Today outfit must remain intact when garments move to laundry');

  await req('DELETE', `/api/profiles/${pid}`);

  // (b) buildDaySplitsFromHourly & getForecastForProfile({ dayOffset: 1 }) slice Day-2 cleanly
  const twoDayHourly = {
    time: [
      '2026-12-28T08:00', '2026-12-28T14:00', '2026-12-28T17:00',
      '2026-12-29T08:00', '2026-12-29T14:00', '2026-12-29T17:00',
    ],
    temperature_2m: [22, 27, 25, 19, 33, 28],
    precipitation_probability: [0, 5, 10, 15, 20, 75],
    weather_code: [0, 1, 1, 2, 0, 61],
  };

  const day1Splits = buildDaySplitsFromHourly(twoDayHourly, { targetDate: '2026-12-28' });
  assert.equal(day1Splits.day_splits.morning.temp, 22);
  assert.equal(day1Splits.day_splits.afternoon.temp, 27);
  assert.equal(day1Splits.day_splits.evening.rainChance, 10);
  assert.equal(day1Splits.eveningCommuteRain, false);

  const day2Splits = buildDaySplitsFromHourly(twoDayHourly, { targetDate: '2026-12-29' });
  assert.equal(day2Splits.day_splits.morning.temp, 19);
  assert.equal(day2Splits.day_splits.afternoon.temp, 33);
  assert.equal(day2Splits.day_splits.evening.rainChance, 75);
  assert.equal(day2Splits.hotAfternoon, true);
  assert.equal(day2Splits.eveningCommuteRain, true);

  const origFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (url, opts) => {
    const s = String(url);
    requestedUrls.push(s);
    if (s.includes('api.open-meteo.com/v1/forecast')) {
      return new Response(
        JSON.stringify({
          daily: {
            time: ['2026-12-28', '2026-12-29'],
            temperature_2m_min: [22, 19],
            temperature_2m_max: [27, 33],
            weathercode: [1, 61],
            precipitation_probability_max: [10, 75],
          },
          hourly: twoDayHourly,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return origFetch(url, opts);
  };
  try {
    const mockProfile = { town: 'DayOffsetTestCity', latitude: 11.1234, longitude: 77.1234 };
    const todayForecast = await getForecastForProfile(mockProfile, { dayOffset: 0 });
    const tomorrowForecast = await getForecastForProfile(mockProfile, { dayOffset: 1 });
    assert.ok(requestedUrls.some((u) => u.includes('forecast_days=2')), 'dayOffset: 1 must request forecast_days=2');
    assert.equal(todayForecast.forecastDate, '2026-12-28');
    assert.equal(todayForecast.tempMax, 27);
    assert.equal(todayForecast.isWet, false);
    assert.equal(tomorrowForecast.forecastDate, '2026-12-29');
    assert.equal(tomorrowForecast.dayOffset, 1);
    assert.equal(tomorrowForecast.tempMin, 19);
    assert.equal(tomorrowForecast.tempMax, 33);
    assert.equal(tomorrowForecast.eveningCommuteRain, true);
    assert.ok(tomorrowForecast.essentials.some((e) => e.kind === 'umbrella'), 'Tomorrow rainy forecast must include umbrella');
    assert.ok(tomorrowForecast.essentials.some((e) => e.kind === 'sun'), 'Tomorrow 33C peak must include sun/water tip');
    assert.ok(!todayForecast.essentials.some((e) => e.kind === 'umbrella'), 'Today dry forecast must not inherit tomorrow umbrella');
  } finally {
    globalThis.fetch = origFetch;
  }

  // Verify wttr.in backup slices weather[1] when Open-Meteo fails for dayOffset: 1
  globalThis.fetch = async (url, opts) => {
    const s = String(url);
    if (s.includes('api.open-meteo.com')) {
      return new Response('rate limited', { status: 429 });
    }
    if (s.includes('wttr.in')) {
      return new Response(
        JSON.stringify({
          weather: [
            {
              date: '2026-12-28',
              mintempC: '22',
              maxtempC: '28',
              hourly: [
                { time: '900', tempC: '24', chanceofrain: '0', weatherDesc: [{ value: 'Clear' }] },
                { time: '1500', tempC: '28', chanceofrain: '0', weatherDesc: [{ value: 'Sunny' }] },
                { time: '1800', tempC: '25', chanceofrain: '5', weatherDesc: [{ value: 'Clear' }] },
              ],
            },
            {
              date: '2026-12-29',
              mintempC: '15',
              maxtempC: '21',
              hourly: [
                { time: '900', tempC: '16', chanceofrain: '10', weatherDesc: [{ value: 'Cloudy' }] },
                { time: '1500', tempC: '21', chanceofrain: '55', weatherDesc: [{ value: 'Rain' }] },
                { time: '1800', tempC: '17', chanceofrain: '65', weatherDesc: [{ value: 'Light rain' }] },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return origFetch(url, opts);
  };
  try {
    const backupTom = await getForecastForProfile(
      { town: 'WttrDay2TestCity', latitude: 12.3456, longitude: 76.5432 },
      { dayOffset: 1 }
    );
    assert.equal(backupTom.source, 'wttr.in');
    assert.equal(backupTom.forecastDate, '2026-12-29');
    assert.equal(backupTom.tempMin, 15);
    assert.equal(backupTom.tempMax, 21);
    assert.equal(backupTom.eveningCommuteRain, true);
    assert.ok(backupTom.essentials.some((e) => e.kind === 'umbrella'));
    assert.ok(backupTom.essentials.some((e) => e.kind === 'sweater'));
  } finally {
    globalThis.fetch = origFetch;
  }
});
