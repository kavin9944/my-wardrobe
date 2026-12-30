// Real Open-Meteo geocoding + daily & hourly forecast (free, no API key needed).
// Includes 30-minute in-memory cache + graceful offline fallback so the app stays responsive.

const cache = new Map();
const CACHE_TTL_MS = 30 * 60 * 1000;
const FALLBACK_CACHE_TTL_MS = 60 * 1000; // Never trap users on offline fallback for 30 min
const WEATHER_HEADERS = { 'User-Agent': 'MyWardrobe/1.0 (https://my-wardrobe-o7mk.onrender.com)' };

function wmoToDescription(code) {
  if (code === 0) return { label: 'clear', isWet: false };
  if (code >= 1 && code <= 3) return { label: 'partly cloudy', isWet: false };
  if (code === 45 || code === 48) return { label: 'foggy', isWet: false };
  if (code >= 51 && code <= 57) return { label: 'light drizzle', isWet: true };
  if (code >= 61 && code <= 67) return { label: 'rain', isWet: true };
  if (code >= 71 && code <= 77) return { label: 'snowy', isWet: true };
  if (code >= 80 && code <= 82) return { label: 'showers', isWet: true };
  if (code >= 85 && code <= 86) return { label: 'snow showers', isWet: true };
  if (code >= 95) return { label: 'stormy', isWet: true };
  return { label: 'mild', isWet: false };
}

function getHourFromIso(ts) {
  const m = String(ts || '').match(/T(\d{2}):/);
  return m ? Number(m[1]) : -1;
}

export function buildDaySplitsFromHourly(hourly, { targetDate = null } = {}) {
  if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly.temperature_2m)) {
    return {
      day_splits: null,
      hotAfternoon: false,
      tempSwing: false,
      morningRain: false,
      eveningCommuteRain: false,
    };
  }

  let times = hourly.time;
  let temps = hourly.temperature_2m;
  let precips = Array.isArray(hourly.precipitation_probability) ? hourly.precipitation_probability : [];
  let codes = Array.isArray(hourly.weather_code) ? hourly.weather_code : [];

  if (targetDate) {
    const prefix = `${targetDate}T`;
    const filteredIdx = [];
    for (let i = 0; i < times.length; i += 1) {
      if (String(times[i] || '').startsWith(prefix)) filteredIdx.push(i);
    }
    if (filteredIdx.length === 0) {
      return {
        day_splits: null,
        hotAfternoon: false,
        tempSwing: false,
        morningRain: false,
        eveningCommuteRain: false,
      };
    }
    times = filteredIdx.map((i) => times[i]);
    temps = filteredIdx.map((i) => temps[i]);
    precips = filteredIdx.map((i) => precips[i] ?? 0);
    codes = filteredIdx.map((i) => codes[i] ?? 1);
  }

  const sliceWindow = (targetHours, label, timeLabel, pickMaxTemp = false) => {
    const indices = [];
    for (let i = 0; i < times.length; i += 1) {
      if (targetHours.includes(getHourFromIso(times[i]))) indices.push(i);
    }
    if (indices.length === 0) return null;

    let temp = Number(temps[indices[0]]);
    let maxPrecip = Number(precips[indices[0]] ?? 0);
    let worstCode = Number(codes[indices[0]] ?? 1);

    for (const idx of indices) {
      const t = Number(temps[idx]);
      const p = Number(precips[idx] ?? 0);
      const c = Number(codes[idx] ?? 1);
      if (pickMaxTemp ? t > temp : false) temp = t;
      if (p >= maxPrecip) {
        maxPrecip = p;
        if (wmoToDescription(c).isWet) worstCode = c;
      }
      if (c > worstCode && !wmoToDescription(worstCode).isWet) worstCode = c;
    }

    const mapped = wmoToDescription(worstCode);
    const isWet = mapped.isWet || maxPrecip >= 40;
    const condition = isWet && !mapped.isWet ? 'chance of rain' : mapped.label;

    return {
      label,
      time: timeLabel,
      temp: Math.round(temp),
      rainChance: Math.round(maxPrecip),
      condition,
      isWet,
    };
  };

  const morning = sliceWindow([8], 'Morning', '8 AM', false);
  const afternoon = sliceWindow([13, 14, 15], 'Afternoon', '2 PM', true);
  const evening = sliceWindow([17, 18], 'Evening', '5–6 PM', true);

  if (!morning && !afternoon && !evening) {
    return {
      day_splits: null,
      hotAfternoon: false,
      tempSwing: false,
      morningRain: false,
      eveningCommuteRain: false,
    };
  }

  const hotAfternoon = (afternoon?.temp ?? 0) >= 30;
  const tempSwing = morning && afternoon ? afternoon.temp - morning.temp >= 8 : false;
  const morningRain = (morning?.rainChance ?? 0) >= 40;
  const eveningCommuteRain = (evening?.rainChance ?? 0) >= 40;

  return {
    day_splits: { morning, afternoon, evening },
    hotAfternoon,
    tempSwing,
    morningRain,
    eveningCommuteRain,
  };
}

export function buildWeatherEssentials(weather) {
  if (!weather) return [];
  const items = [];
  const tempMin = Number(weather.tempMin ?? 22);
  const tempMax = Number(weather.tempMax ?? 26);
  const morningTemp = weather.day_splits?.morning?.temp;
  const afternoonTemp = weather.day_splits?.afternoon?.temp ?? tempMax;
  const eveningTemp = weather.day_splits?.evening?.temp;
  const precip = Number(weather.precipChance ?? 0);
  const morningRain = Boolean(weather.morningRain || (weather.day_splits?.morning?.rainChance ?? 0) >= 35);
  const afternoonRain = (weather.day_splits?.afternoon?.rainChance ?? 0) >= 35;
  const eveningRain = Boolean(weather.eveningCommuteRain || (weather.day_splits?.evening?.rainChance ?? 0) >= 35);
  const isWet = Boolean(weather.isWet || precip >= 35 || morningRain || afternoonRain || eveningRain);

  if (isWet) {
    const condLabel = String(weather.condition || 'rain').toLowerCase();
    const when = morningRain && eveningRain
      ? 'Rain expected all day (morning & 5–6 PM commute).'
      : eveningRain
        ? 'Rain expected during the 5–6 PM commute.'
        : morningRain
          ? 'Rain expected this morning.'
          : afternoonRain
            ? 'Rain expected this afternoon.'
            : `${condLabel.charAt(0).toUpperCase()}${condLabel.slice(1)} expected today${precip >= 35 ? ` (${Math.round(precip)}%)` : ''}.`;
    items.push({
      kind: 'umbrella',
      item: 'Carry an umbrella',
      reason: when,
    });
  }

  const coldest = Math.min(
    tempMin,
    ...(typeof morningTemp === 'number' ? [morningTemp] : []),
    ...(typeof eveningTemp === 'number' ? [eveningTemp] : [])
  );
  if (coldest <= 16) {
    items.push({
      kind: 'sweater',
      item: 'Wear a sweater / warm jacket',
      reason: `Cold weather (${coldest}°C) — add a warm layer over your outfit.`,
    });
  } else if (coldest <= 21 || weather.tempSwing) {
    const label = typeof morningTemp === 'number' ? `${morningTemp}°C morning` : `${coldest}°C`;
    items.push({
      kind: 'layer',
      item: 'Bring a light sweater / layer',
      reason: weather.tempSwing
        ? `Cool morning (${label}) warming to ${afternoonTemp}°C.`
        : `Chilly ${label} — keep an easy layer handy.`,
    });
  }

  if (afternoonTemp >= 32) {
    items.push({
      kind: 'sun',
      item: 'Sunglasses & water',
      reason: `Warm peak (${afternoonTemp}°C) — stay cool and hydrated.`,
    });
  }

  return items;
}

export async function geocodeTown(town) {
  const query = String(town || '').trim();
  if (!query) return null;
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const data = await res.json();
    const first = data?.results?.[0];
    if (!first) return null;
    return {
      name: first.name,
      country: first.country || '',
      latitude: first.latitude,
      longitude: first.longitude,
    };
  } catch {
    return null;
  }
}

async function fetchWttrBackup(lat, lon, resolvedName, dayOffset = 0) {
  try {
    const target = typeof lat === 'number' && typeof lon === 'number'
      ? `${lat.toFixed(4)},${lon.toFixed(4)}`
      : encodeURIComponent(resolvedName);
    const url = `https://wttr.in/${target}?format=j1`;
    const res = await fetch(url, { headers: WEATHER_HEADERS, signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      console.warn(`[dayrack:weather] wttr.in HTTP ${res.status} for "${resolvedName}"`);
      return null;
    }
    const data = await res.json();
    const day = data?.weather?.[dayOffset];
    const hourly = Array.isArray(day?.hourly) ? day.hourly : [];
    if (!day || hourly.length === 0) return null;

    const pickSlot = (targetTime, label, timeLabel) => {
      const slot = hourly.find((h) => Number(h.time) === targetTime) || hourly[0];
      const temp = Math.round(Number(slot?.tempC ?? day.mintempC ?? 24));
      const rainChance = Math.round(Number(slot?.chanceofrain ?? 0));
      const rawDesc = String(slot?.weatherDesc?.[0]?.value || 'mild').trim().toLowerCase();
      const wet = rainChance >= 40 || /\b(rain|drizzle|shower|storm|thunder|snow)\b/.test(rawDesc);
      return { label, time: timeLabel, temp, rainChance, condition: rawDesc, isWet: wet };
    };

    const morning = pickSlot(900, 'Morning', '8–9 AM');
    const afternoon = pickSlot(1500, 'Afternoon', '2–3 PM');
    const evening = pickSlot(1800, 'Evening', '5–6 PM');
    const min = Math.round(Number(day.mintempC ?? Math.min(morning.temp, afternoon.temp, evening.temp)));
    const max = Math.round(Number(day.maxtempC ?? Math.max(morning.temp, afternoon.temp, evening.temp)));
    const maxRain = Math.max(...hourly.map((h) => Number(h.chanceofrain ?? 0)));
    const wetDesc = hourly
      .map((h) => String(h?.weatherDesc?.[0]?.value || '').trim().toLowerCase())
      .find((d) => /\b(rain|drizzle|shower|storm|thunder|snow)\b/.test(d));
    const desc = wetDesc || String(afternoon.condition || 'partly cloudy').trim().toLowerCase();
    const isWet = Boolean(wetDesc) || maxRain >= 50 || morning.rainChance >= 40 || evening.rainChance >= 40;

    const baseValue = {
      town: resolvedName,
      latitude: lat ?? null,
      longitude: lon ?? null,
      tempMin: min,
      tempMax: max,
      precipChance: Math.round(maxRain),
      isWet,
      condition: desc,
      summary: `${min} to ${max}° and ${desc}.`,
      live: true,
      stale: false,
      source: 'wttr.in',
      dayOffset,
      forecastDate: day.date || null,
      fetchedAt: new Date().toISOString(),
      day_splits: { morning, afternoon, evening },
      hotAfternoon: afternoon.temp >= 30,
      tempSwing: afternoon.temp - morning.temp >= 8,
      morningRain: morning.rainChance >= 40,
      eveningCommuteRain: evening.rainChance >= 40,
    };
    return { ...baseValue, essentials: buildWeatherEssentials(baseValue) };
  } catch (err) {
    console.warn(`[dayrack:weather] wttr.in backup failed for "${resolvedName}": ${err?.message || 'network error'}`);
    return null;
  }
}

export async function getForecastForProfile(profile, { dayOffset = 0 } = {}) {
  const town = String(profile?.town || 'Bengaluru').trim();
  const offset = Math.max(0, Math.min(6, Math.trunc(Number(dayOffset) || 0)));
  const cacheKey = `${town.toLowerCase()}:${profile?.latitude ?? ''}:${profile?.longitude ?? ''}:d${offset}`;
  const hit = cache.get(cacheKey);
  const ttl = hit?.value?.live ? CACHE_TTL_MS : FALLBACK_CACHE_TTL_MS;
  if (hit && Date.now() - hit.ts < ttl) {
    return hit.value;
  }

  let lat = profile?.latitude;
  let lon = profile?.longitude;
  let resolvedName = town;

  if (typeof lat !== 'number' || typeof lon !== 'number') {
    const geo = await geocodeTown(town);
    if (geo) {
      lat = geo.latitude;
      lon = geo.longitude;
      resolvedName = geo.name;
    }
  }

  if (typeof lat === 'number' && typeof lon === 'number') {
    try {
      const forecastDays = Math.max(1, offset + 1);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max&hourly=temperature_2m,precipitation_probability,weather_code&timezone=auto&forecast_days=${forecastDays}`;
      const res = await fetch(url, { headers: WEATHER_HEADERS, signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const data = await res.json();
        const d = data?.daily;
        if (d && Array.isArray(d.temperature_2m_min) && d.temperature_2m_min.length > offset) {
          const min = Math.round(d.temperature_2m_min[offset]);
          const max = Math.round(d.temperature_2m_max[offset]);
          const code = Number(d.weathercode?.[offset] ?? 1);
          const precip = Number(d.precipitation_probability_max?.[offset] ?? 0);
          const targetDate = Array.isArray(d.time) ? d.time[offset] || null : null;
          const mapped = wmoToDescription(code);
          const splitInfo = buildDaySplitsFromHourly(data?.hourly, { targetDate });
          const isWet = mapped.isWet || precip >= 50 || splitInfo.morningRain || splitInfo.eveningCommuteRain;
          const desc = isWet && !mapped.isWet ? 'chance of rain' : mapped.label;
          const baseValue = {
            town: resolvedName,
            latitude: lat,
            longitude: lon,
            tempMin: min,
            tempMax: max,
            precipChance: precip,
            isWet,
            condition: desc,
            summary: `${min} to ${max}° and ${desc}.`,
            live: true,
            stale: false,
            source: 'open-meteo',
            dayOffset: offset,
            forecastDate: targetDate,
            fetchedAt: new Date().toISOString(),
            day_splits: splitInfo.day_splits,
            hotAfternoon: splitInfo.hotAfternoon,
            tempSwing: splitInfo.tempSwing,
            morningRain: splitInfo.morningRain,
            eveningCommuteRain: splitInfo.eveningCommuteRain,
          };
          const value = { ...baseValue, essentials: buildWeatherEssentials(baseValue) };
          console.log(`[dayrack:weather] Open-Meteo live ok for "${resolvedName}" (d+${offset}): ${value.summary}`);
          cache.set(cacheKey, { ts: Date.now(), value });
          return value;
        }
      } else {
        console.warn(`[dayrack:weather] Open-Meteo HTTP ${res.status} for "${resolvedName}"`);
      }
    } catch (err) {
      console.warn(`[dayrack:weather] Open-Meteo fetch failed for "${resolvedName}": ${err?.message || 'network error'}`);
      // fall through to stale cache or graceful offline fallback
    }
  } else {
    console.warn(`[dayrack:weather] Geocoding returned no coordinates for "${town}"`);
  }

  // Backup live weather source when Open-Meteo rate-limits Render's shared cloud IP (HTTP 429) or times out
  const backup = await fetchWttrBackup(lat, lon, resolvedName, offset);
  if (backup) {
    console.log(`[dayrack:weather] wttr.in live ok for "${resolvedName}": ${backup.summary}`);
    cache.set(cacheKey, { ts: Date.now(), value: backup });
    return backup;
  }

  // Prefer stale cached live forecast over generic estimate when temporarily offline
  if (hit && hit.value?.live) {
    console.warn(`[dayrack:weather] Serving stale cached forecast for "${town}"`);
    return { ...hit.value, stale: true, live: false };
  }

  // Graceful offline fallback (null day_splits so UI stays honest when hourly forecast is unreachable)
  const lower = town.toLowerCase();
  const isCool = ['london', 'surrey', 'manchester', 'edinburgh', 'dublin', 'seattle', 'toronto', 'berlin', 'amsterdam', 'paris', 'new york', 'chicago'].some((c) => lower.includes(c));
  const value = isCool
    ? {
        town,
        latitude: lat ?? null,
        longitude: lon ?? null,
        tempMin: 6,
        tempMax: 12,
        precipChance: 60,
        isWet: true,
        condition: 'wet',
        summary: '6 to 12° and wet.',
        live: false,
        stale: false,
        source: 'fallback',
        dayOffset: offset,
        forecastDate: null,
        fetchedAt: new Date().toISOString(),
        day_splits: null,
        hotAfternoon: false,
        tempSwing: false,
        morningRain: false,
        eveningCommuteRain: false,
      }
    : {
        town,
        latitude: lat ?? null,
        longitude: lon ?? null,
        tempMin: 21,
        tempMax: 29,
        precipChance: 10,
        isWet: false,
        condition: 'clear',
        summary: '21 to 29° and clear.',
        live: false,
        stale: false,
        source: 'fallback',
        dayOffset: offset,
        forecastDate: null,
        fetchedAt: new Date().toISOString(),
        day_splits: null,
        hotAfternoon: false,
        tempSwing: false,
        morningRain: false,
        eveningCommuteRain: false,
      };
  value.essentials = buildWeatherEssentials(value);
  console.warn(`[dayrack:weather] Using offline fallback forecast for "${town}": ${value.summary}`);
  cache.set(cacheKey, { ts: Date.now(), value });
  return value;
}
