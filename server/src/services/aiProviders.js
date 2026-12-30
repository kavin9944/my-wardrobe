// Server-side BYO-AI provider proxy for OpenAI (ChatGPT), Gemini, OpenRouter, and Claude.
// API keys remain encrypted in SQLite and are NEVER returned to the browser.
import { normalizeColorName, normalizeFabric } from '../../../shared/styles.js';

const VALID_CATEGORIES = new Set(['top', 'tshirt', 'outer', 'bottom', 'shoes', 'traditional', 'accessory']);

function sanitizeProviderError(rawText = '', apiKey = '') {
  let msg = String(rawText || '').slice(0, 180);
  if (apiKey) msg = msg.split(apiKey).join('[redacted]');
  msg = msg.replace(/([?&]key=)[^&\s"']+/gi, '$1[redacted]');
  return msg;
}

export const PROVIDER_CATALOG = {
  openai: {
    id: 'openai',
    label: 'ChatGPT',
    defaultModel: 'gpt-4o-mini',
    placeholder: 'sk-...',
    hint: 'Connect using your OpenAI API key. Used for styling and optional try-on images.',
  },
  gemini: {
    id: 'gemini',
    label: 'Gemini',
    defaultModel: 'gemini-3.1-flash-lite',
    placeholder: 'AIza... or AQ...',
    hint: 'Connect using your Google AI Studio Gemini API key. Leave model blank to use the default.',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'openai/gpt-4o-mini',
    placeholder: 'sk-or-...',
    hint: 'Connect one OpenRouter key to route across many models.',
  },
  claude: {
    id: 'claude',
    label: 'Claude',
    defaultModel: 'claude-3-5-sonnet-latest',
    placeholder: 'sk-ant-...',
    hint: 'Connect using your Anthropic API key for conversational outfit advice.',
  },
};

export function sanitizeModelName(provider, rawModel = '') {
  const meta = PROVIDER_CATALOG[provider];
  const fallback = meta?.defaultModel || '';
  const cleaned = String(rawModel || '').trim();
  if (!cleaned) return fallback;
  // Reject obvious label text pasted by mistake (e.g. "Gemini API Key")
  if (/\s/.test(cleaned) || !/^[a-z0-9._:/-]+$/i.test(cleaned)) {
    return fallback;
  }
  if (provider === 'gemini' && /^gemini-2\.5-flash(-lite)?$/i.test(cleaned)) {
    return meta.defaultModel;
  }
  return cleaned;
}

export async function testProviderKey(provider, apiKey, modelOverride = '') {
  const meta = PROVIDER_CATALOG[provider];
  if (!meta) throw new Error('Unsupported AI provider.');
  const model = sanitizeModelName(provider, modelOverride);
  const prompt = 'Reply with the single word OK.';

  try {
    if (provider === 'openai' || provider === 'openrouter') {
      const endpoint =
        provider === 'openai'
          ? 'https://api.openai.com/v1/chat/completions'
          : 'https://openrouter.ai/api/v1/chat/completions';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 8,
        }),
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) {
        const err = await res.text();
        return { ok: false, error: `HTTP ${res.status}: ${sanitizeProviderError(err, apiKey)}` };
      }
      return { ok: true, model };
    }

    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) {
        const err = await res.text();
        return { ok: false, error: `HTTP ${res.status}: ${sanitizeProviderError(err, apiKey)}` };
      }
      return { ok: true, model };
    }

    if (provider === 'claude') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 16,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) {
        const err = await res.text();
        return { ok: false, error: `HTTP ${res.status}: ${sanitizeProviderError(err, apiKey)}` };
      }
      return { ok: true, model };
    }

    return { ok: false, error: 'Unsupported provider' };
  } catch (err) {
    return { ok: false, error: sanitizeProviderError(err?.message || 'Network check failed.', apiKey) };
  }
}

export async function generateProviderAdvice({ provider, apiKey, model, systemPrompt, userPrompt }) {
  const meta = PROVIDER_CATALOG[provider];
  if (!meta) return null;
  const targetModel = model || meta.defaultModel;

  try {
    if (provider === 'openai' || provider === 'openrouter') {
      const endpoint =
        provider === 'openai'
          ? 'https://api.openai.com/v1/chat/completions'
          : 'https://openrouter.ai/api/v1/chat/completions';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 280,
          temperature: 0.6,
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.choices?.[0]?.message?.content?.trim() || null;
    }

    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ parts: [{ text: userPrompt }] }],
          generationConfig: { maxOutputTokens: 280, temperature: 0.6 },
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    }

    if (provider === 'claude') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: 280,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.content?.[0]?.text?.trim() || null;
    }
  } catch {
    return null;
  }
  return null;
}

const VALID_PATTERNS = new Set(['solid', 'striped', 'checkered', 'patterned']);

export async function analyzeGarmentPhotoWithGemini({ apiKey, model, base64Data, mimeType }) {
  const targetModel = model || PROVIDER_CATALOG.gemini.defaultModel;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const prompt = [
    'You are an expert fashion merchandiser identifying the true color of a garment in a phone photo.',
    'Rules:',
    '1. Identify the dominant fabric color of the clothing item ONLY. Completely ignore background walls, floors, marble tiles, tables, hangers, hands, skin, brand tags, and cast shadows.',
    '2. Mentally white-balance warm indoor lighting and shadows so light or pastel garments do NOT look grey or olive.',
    '3. Do NOT default to "Grey" for off-white, cream, beige, peach, light pink, ivory, khaki, muted/sage green, or light patterned shirts. Use "Grey" or "Charcoal" ONLY when the actual fabric is truly neutral achromatic grey.',
    '4. For striped, checkered, plaid, or patterned shirts, set "color" to the base fabric color (e.g., "off-white", "white", "cream", "light blue") and "secondaryColor" to the dominant stripe/check/pattern color.',
    '5. Use specific, accurate fashion color names such as: White, Off-White, Ivory, Cream, Beige, Sand, Khaki, Peach, Light Pink, Dusty Rose, Coral, Terracotta, Burgundy, Maroon, Red, Rust, Mustard, Yellow, Sage Green, Mint Green, Olive, Forest Green, Teal, Sky Blue, Light Blue, Royal Blue, Indigo, Navy, Lavender, Purple, Brown, Taupe, Light Grey, Grey, Charcoal, Black.',
    '',
    'Return ONLY a JSON object with these exact keys:',
    '- "color": primary/base garment color in 1-3 words (lowercase).',
    '- "secondaryColor": stripe/check/trim/accent color in 1-2 words (lowercase), or "" if solid.',
    '- "pattern": one of "solid", "striped", "checkered", "patterned".',
    '- "category": one of "top", "outer", "bottom", "shoes", "traditional", "accessory".',
    '- "fabric": one of "Cotton", "Linen", "Denim", "Synthetic", "Wool", "Blend", or null if unsure.',
    '- "suggestedName": concise 2-5 word name including base color and pattern when present (e.g., "Off-white striped shirt", "White checkered shirt", "Cream cotton shirt", "Peach linen shirt", "Sage green shirt").',
  ].join('\n');

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: base64Data } },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
          // Headroom for Gemini 2.5 Flash thinking tokens so JSON output is never truncated
          maxOutputTokens: 800,
        },
      }),
      signal: AbortSignal.timeout(18000),
    });

    if (!res.ok) {
      const errText = await res.text();
      return {
        ok: false,
        model: targetModel,
        error: `Gemini HTTP ${res.status}: ${sanitizeProviderError(errText, apiKey)}`,
      };
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const textPart = parts.find((p) => typeof p?.text === 'string' && p.text.trim() && !p.thought)?.text || '';
    const rawText = textPart.trim();
    if (!rawText) {
      return { ok: false, model: targetModel, error: 'Gemini returned an empty response.' };
    }

    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    const color = normalizeColorName(parsed?.color || '');
    if (!color) {
      return { ok: false, model: targetModel, error: 'Gemini could not determine a garment color.' };
    }

    const secondaryColor = normalizeColorName(parsed?.secondaryColor || '');
    const rawPattern = String(parsed?.pattern || '').trim().toLowerCase();
    const pattern = VALID_PATTERNS.has(rawPattern) ? rawPattern : 'solid';
    const rawCat = String(parsed?.category || '').trim().toLowerCase();
    const category = VALID_CATEGORIES.has(rawCat) ? rawCat : null;
    const normFab = parsed?.fabric ? normalizeFabric(parsed.fabric) : null;
    const fabric =
      normFab && ['Cotton', 'Linen', 'Denim', 'Synthetic', 'Wool', 'Blend'].includes(normFab)
        ? normFab
        : null;
    const suggestedName = String(parsed?.suggestedName || '').trim().replace(/\s+/g, ' ').slice(0, 60) || null;

    return {
      ok: true,
      model: targetModel,
      detection: {
        color,
        secondaryColor,
        pattern,
        category,
        fabric,
        suggestedName,
      },
    };
  } catch (err) {
    return {
      ok: false,
      model: targetModel,
      error: sanitizeProviderError(err?.message || 'Gemini photo analysis failed.', apiKey),
    };
  }
}

export async function pickContrastOutfitWithGemini({
  apiKey,
  model,
  shirts = [],
  pants = [],
  occasions = [],
  weather = null,
  prevIds = [],
  pinnedIds = [],
  avoidPantColors = [],
}) {
  if (shirts.length === 0 || pants.length === 0) return null;
  const targetModel = model || PROVIDER_CATALOG.gemini.defaultModel;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const pinnedSet = new Set(pinnedIds);
  const pinnedShirt = shirts.find((s) => pinnedSet.has(s.id));
  const pinnedPant = pants.find((p) => pinnedSet.has(p.id));
  const prevSet = new Set(prevIds);
  const avoidColorSet = new Set(avoidPantColors.map((c) => String(c || '').toLowerCase()).filter(Boolean));
  const hasAltPantColor = !pinnedPant && pants.some((p) => !avoidColorSet.has(String(p.color || '').toLowerCase()));

  const summarize = (list) =>
    list.map((g) => ({
      id: g.id,
      name: g.name,
      color: g.color,
      secondaryColor: g.secondaryColor || '',
      fabric: g.fabric || 'Cotton',
    }));

  const prompt = [
    'You are an editorial menswear colour stylist choosing the BEST Shirt + Pant outfit with sharp, tasteful dressing contrast.',
    'Rules:',
    '1. Choose EXACTLY 1 shirtId from SHIRTS and 1 pantId from PANTS.',
    '2. Prioritize flattering fashion contrast: pair light shirts (white, off-white, cream, light grey, light pink, beige) with dark/grounded bottoms (black, charcoal, dark grey, navy, dark jean), and muted green/sage shirts with cream, off-white, beige, or charcoal bottoms. Avoid flat washed-out combinations (e.g. cream+beige, white+off-white, sage+sage, charcoal+black).',
    '3. Respect formality: Cotton shirt + Cotton pant = Formal; Jean pant = Casual.',
    pinnedShirt ? `4. REQUIRED pinned shirtId: "${pinnedShirt.id}".` : '',
    pinnedPant ? `4. REQUIRED pinned pantId: "${pinnedPant.id}".` : '',
    prevIds.length > 0 && !pinnedShirt && shirts.length > 1
      ? `5. MUST pick a DIFFERENT shirtId than: ${prevIds.filter((id) => shirts.some((s) => s.id === id)).join(', ') || 'none'}.`
      : '',
    prevIds.length > 0 && !pinnedPant && pants.length > 1
      ? `6. MUST pick a DIFFERENT pantId than: ${prevIds.filter((id) => pants.some((p) => p.id === id)).join(', ') || 'none'}${hasAltPantColor && avoidColorSet.size > 0 ? ` and prefer a different pant color than: ${[...avoidColorSet].join(', ')}` : ''}.`
      : '',
    occasions.length > 0 ? `Occasions: ${occasions.join(', ')}.` : '',
    weather?.summary ? `Weather: ${weather.summary}.` : '',
    `SHIRTS: ${JSON.stringify(summarize(shirts))}`,
    `PANTS: ${JSON.stringify(summarize(pants))}`,
    'Return ONLY JSON with keys: {"shirtId":"...","pantId":"...","rationale":"one concise plain sentence explaining the color contrast & Formal/Casual look."}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.7,
          maxOutputTokens: 600,
        },
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.find((p) => typeof p?.text === 'string' && p.text.trim() && !p.thought)?.text?.trim() || '';
    if (!text) return null;
    const parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
    const validShirt = shirts.find((s) => s.id === parsed?.shirtId);
    const validPant = pants.find((p) => p.id === parsed?.pantId);
    if (!validShirt || !validPant) return null;
    if (pinnedShirt && validShirt.id !== pinnedShirt.id) return null;
    if (pinnedPant && validPant.id !== pinnedPant.id) return null;
    // Reject if Gemini repeated the exact previous pant (or color when another pant color exists)
    if (!pinnedPant && pants.length > 1 && prevSet.has(validPant.id)) return null;
    if (hasAltPantColor && avoidColorSet.has(String(validPant.color || '').toLowerCase())) return null;
    return {
      shirtId: validShirt.id,
      pantId: validPant.id,
      rationale: String(parsed?.rationale || '').trim().slice(0, 220),
      model: targetModel,
    };
  } catch {
    return null;
  }
}

export async function planCalendarWithGemini({ apiKey, model, daySpecs = [], weather = null }) {
  if (!apiKey || daySpecs.length === 0) return {};
  const targetModel = sanitizeModelName('gemini', model);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payloadDays = daySpecs.map((d) => ({
    date: d.date,
    weekday: d.weekday,
    style: d.isCasualDay ? 'Casual' : 'Formal',
    allowedTops: d.tops.map((g) => ({ id: g.id, name: g.name, color: g.color, category: g.category })),
    allowedPants: d.pants.map((g) => ({ id: g.id, name: g.name, color: g.color, fabric: g.fabric || 'Cotton' })),
    allowedShoes: d.shoes.map((g) => ({ id: g.id, name: g.name, color: g.color })),
  }));

  const prompt = [
    'You are an editorial menswear stylist filling an outfit calendar.',
    'Rules:',
    '1. For EACH day in DAYS, pick EXACTLY 1 topId from allowedTops, 1 pantId from allowedPants, and 1 shoeId from allowedShoes (if non-empty, else "").',
    '2. Avoid repeating the SAME topId or pantId on consecutive days whenever alternatives exist.',
    '3. Prioritize crisp light-vs-dark colour contrast and avoid washed-out matches (cream+beige, white+off-white, sage+sage).',
    weather?.summary ? `Current weather context: ${weather.summary}.` : '',
    `DAYS: ${JSON.stringify(payloadDays)}`,
    'Return ONLY JSON object: {"plan":[{"date":"YYYY-MM-DD","topId":"...","pantId":"...","shoeId":"...","rationale":"one short sentence"}]}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.65,
          maxOutputTokens: 1600,
        },
      }),
      signal: AbortSignal.timeout(18000),
    });
    if (!res.ok) {
      console.warn(`[dayrack:ai] calendar batch plan HTTP ${res.status} (${targetModel})`);
      return {};
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.find((p) => typeof p?.text === 'string' && p.text.trim() && !p.thought)?.text?.trim() || '';
    if (!text) return {};
    const parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
    const out = {};
    const byDate = new Map(daySpecs.map((d) => [d.date, d]));
    for (const entry of parsed?.plan || []) {
      const spec = byDate.get(entry?.date);
      if (!spec) continue;
      const top = spec.tops.find((g) => g.id === entry?.topId);
      const pant = spec.pants.find((g) => g.id === entry?.pantId);
      const shoe = spec.shoes.length > 0 ? spec.shoes.find((g) => g.id === entry?.shoeId) : null;
      if (!top || !pant) continue;
      out[spec.date] = {
        topId: top.id,
        pantId: pant.id,
        shoeId: shoe?.id || null,
        rationale: String(entry?.rationale || '').trim().slice(0, 220),
        model: targetModel,
      };
    }
    return out;
  } catch (err) {
    console.warn(`[dayrack:ai] calendar batch plan failed: ${sanitizeProviderError(err?.message || 'unknown', apiKey)}`);
    return {};
  }
}

export async function suggestWeatherExtrasWithGemini({ apiKey, model, weather, weekday = '' }) {
  if (!apiKey || !weather) return null;
  const targetModel = sanitizeModelName('gemini', model);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = [
    'You are a practical weather-aware wardrobe assistant.',
    'Analyze the forecast below and list 0 to 3 EXTRA accessories/layers to carry or wear beyond Shirt + Pant + Shoes.',
    'Examples: umbrella (if rain/drizzle/showers >= 35%), sweater or warm jacket (if cold <= 16°C), light sweater/layer (if cool morning <= 21°C or big temp swing), sunglasses & water (if hot >= 32°C).',
    'If weather is mild and dry with no extras needed, return an empty array [].',
    `Day: ${weekday || 'Today'}`,
    `Location: ${weather.town || 'Unknown'}`,
    `Summary: ${weather.summary}`,
    `Min/Max: ${weather.tempMin}°C to ${weather.tempMax}°C, Rain chance: ${weather.precipChance ?? 0}%`,
    weather.day_splits ? `Splits: ${JSON.stringify(weather.day_splits)}` : '',
    'Return ONLY JSON: {"essentials":[{"kind":"umbrella"|"sweater"|"layer"|"sun","item":"short action (2-5 words)","reason":"one crisp phrase"}]}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2,
          maxOutputTokens: 320,
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.find((p) => typeof p?.text === 'string' && p.text.trim() && !p.thought)?.text?.trim() || '';
    if (!text) return null;
    const parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
    const validKinds = new Set(['umbrella', 'sweater', 'layer', 'sun']);
    const list = Array.isArray(parsed?.essentials) ? parsed.essentials : [];
    const clean = list
      .filter((x) => x && typeof x.item === 'string' && x.item.trim())
      .slice(0, 3)
      .map((x) => ({
        kind: validKinds.has(String(x.kind)) ? String(x.kind) : 'layer',
        item: String(x.item).trim().slice(0, 48),
        reason: String(x.reason || '').trim().slice(0, 90),
        ai: true,
      }));
    return clean;
  } catch {
    return null;
  }
}
