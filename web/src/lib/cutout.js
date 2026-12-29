// Client-side garment image pipeline:
// 1. Edge-flood plain-background removal for flat-lay/wall thumbnails.
// 2. Center-torso crop & background-pixel exclusion (ignores walls, floors, hangers, shadows).
// 3. White-balance & indoor exposure normalization.
// 4. Deterministic k-means clustering in CIE L*a*b* space + CIEDE2000 perceptual color matching
//    (prevents light/cream/peach/sage/patterned shirts from collapsing into "grey" or "olive").
import { deltaE2000, inferGarmentMetadata, nearestColorFromLab, rgbToLab } from '@shared/styles.js';

function clampByte(n) {
  return Math.max(0, Math.min(255, n));
}

function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function sampleRegionRgb(data, w, h, x0, y0, x1, y1, step = 4) {
  const pts = [];
  const xs = Math.max(0, Math.floor(w * x0));
  const xe = Math.min(w, Math.floor(w * x1));
  const ys = Math.max(0, Math.floor(h * y0));
  const ye = Math.min(h, Math.floor(h * y1));
  for (let y = ys; y < ye; y += step) {
    for (let x = xs; x < xe; x += step) {
      const idx = (y * w + x) * 4;
      if (data[idx + 3] > 200) {
        pts.push([data[idx], data[idx + 1], data[idx + 2]]);
      }
    }
  }
  return pts;
}

function buildBackgroundLabPalette(data, w, h) {
  const step = Math.max(3, Math.floor(Math.min(w, h) / 70));
  // Left/right wall strips + bottom floor strip (common in hanging shirt photos)
  const leftWall = sampleRegionRgb(data, w, h, 0.0, 0.14, 0.08, 0.62, step);
  const rightWall = sampleRegionRgb(data, w, h, 0.92, 0.14, 1.0, 0.62, step);
  const floorStrip = sampleRegionRgb(data, w, h, 0.08, 0.85, 0.92, 0.98, step);
  const wallPts = leftWall.concat(rightWall);

  const bgLabs = [];
  if (wallPts.length >= 12) {
    const wr = median(wallPts.map((p) => p[0]));
    const wg = median(wallPts.map((p) => p[1]));
    const wb = median(wallPts.map((p) => p[2]));
    bgLabs.push({ kind: 'wall', rgb: [wr, wg, wb], lab: rgbToLab(wr, wg, wb) });
  }
  if (floorStrip.length >= 12) {
    const fr = median(floorStrip.map((p) => p[0]));
    const fg = median(floorStrip.map((p) => p[1]));
    const fb = median(floorStrip.map((p) => p[2]));
    bgLabs.push({ kind: 'floor', rgb: [fr, fg, fb], lab: rgbToLab(fr, fg, fb) });
  }
  return bgLabs;
}

// Deterministic k-means clustering in CIE L*a*b* space (k up to 4)
function kMeansLab(labs, k = 4, maxIters = 10) {
  if (labs.length === 0) return [];
  const sorted = labs.slice().sort((a, b) => a[0] - b[0]);
  const actualK = Math.min(k, sorted.length);
  const centroids = [];
  for (let i = 0; i < actualK; i += 1) {
    const idx = Math.min(sorted.length - 1, Math.floor(((i + 0.5) * sorted.length) / actualK));
    centroids.push(sorted[idx].slice());
  }

  let counts = new Array(actualK).fill(0);
  for (let iter = 0; iter < maxIters; iter += 1) {
    const sums = Array.from({ length: actualK }, () => [0, 0, 0]);
    counts = new Array(actualK).fill(0);

    for (let p = 0; p < labs.length; p += 1) {
      const pt = labs[p];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let c = 0; c < actualK; c += 1) {
        const dL = pt[0] - centroids[c][0];
        const da = pt[1] - centroids[c][1];
        const db = pt[2] - centroids[c][2];
        const dist = dL * dL + da * da + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = c;
        }
      }
      sums[bestIdx][0] += pt[0];
      sums[bestIdx][1] += pt[1];
      sums[bestIdx][2] += pt[2];
      counts[bestIdx] += 1;
    }

    let moved = 0;
    for (let c = 0; c < actualK; c += 1) {
      if (counts[c] === 0) continue;
      const nL = sums[c][0] / counts[c];
      const na = sums[c][1] / counts[c];
      const nb = sums[c][2] / counts[c];
      moved += Math.abs(nL - centroids[c][0]) + Math.abs(na - centroids[c][1]) + Math.abs(nb - centroids[c][2]);
      centroids[c] = [nL, na, nb];
    }
    if (moved < 0.25) break;
  }

  return centroids
    .map((lab, idx) => ({ lab, count: counts[idx], share: counts[idx] / labs.length }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.share - a.share);
}

// Exported for Node unit tests against synthetic and real uploaded garment images
export function detectGarmentColorFromImageData(data, w, h) {
  const bgPalette = buildBackgroundLabPalette(data, w, h);

  // Tight center-torso crop: excludes hanger/collar top, green floors/tables bottom, and side walls
  const torsoStep = Math.max(2, Math.floor(Math.min(w, h) / 68));
  let torsoPixels = sampleRegionRgb(data, w, h, 0.24, 0.28, 0.76, 0.68, torsoStep);
  if (torsoPixels.length < 40) {
    torsoPixels = sampleRegionRgb(data, w, h, 0.16, 0.20, 0.84, 0.76, torsoStep);
  }
  if (torsoPixels.length === 0) {
    return { color: 'navy', secondaryColor: '', isPatterned: false };
  }

  // Exclude background pixels matching distinct wall/floor tones if enough foreground remains
  const floorBg = bgPalette.find((b) => b.kind === 'floor');
  const wallBg = bgPalette.find((b) => b.kind === 'wall');
  const filteredNoBg = torsoPixels.filter(([r, g, b]) => {
    const lab = rgbToLab(r, g, b);
    if (floorBg && deltaE2000(lab, floorBg.lab) < 13) return false;
    if (wallBg && deltaE2000(lab, wallBg.lab) < 7.5) return false;
    return true;
  });
  if (filteredNoBg.length >= Math.max(30, torsoPixels.length * 0.42)) {
    torsoPixels = filteredNoBg;
  }

  // Gentle illuminant/white-balance correction using a neutral-ish wall only when a clear cast exists.
  // Tightly clamped so warm cream/beige/peach garments keep their warmth and cool off-white shirts never turn lavender.
  let wbR = 1;
  let wbG = 1;
  let wbB = 1;
  if (wallBg) {
    const [wr, wg, wb] = wallBg.rgb;
    const wAvg = (wr + wg + wb) / 3;
    const wMax = Math.max(wr, wg, wb);
    const wMin = Math.min(wr, wg, wb);
    const spread = wMax - wMin;
    if (wAvg > 130 && spread >= 18 && spread < 58) {
      wbR = Math.max(0.92, Math.min(1.08, 1 + (wAvg / Math.max(1, wr) - 1) * 0.35));
      wbG = Math.max(0.92, Math.min(1.08, 1 + (wAvg / Math.max(1, wg) - 1) * 0.35));
      wbB = Math.max(0.92, Math.min(1.06, 1 + (wAvg / Math.max(1, wb) - 1) * 0.32));
    }
  }

  const wbPixels = torsoPixels.map(([r, g, b]) => [
    clampByte(r * wbR),
    clampByte(g * wbG),
    clampByte(b * wbB),
  ]);

  // Estimate luminance percentiles to drop fold shadows (bottom 15%) and glare (top 5%)
  const lumas = wbPixels.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
  const sortedLuma = lumas.slice().sort((a, b) => a - b);
  const p15 = sortedLuma[Math.floor(sortedLuma.length * 0.15)];
  const p25 = sortedLuma[Math.floor(sortedLuma.length * 0.25)];
  const p85 = sortedLuma[Math.floor(sortedLuma.length * 0.85)];
  const p90 = sortedLuma[Math.floor(sortedLuma.length * 0.90)];
  const p95 = sortedLuma[Math.floor(sortedLuma.length * 0.95)];

  const litPixels = [];
  for (let i = 0; i < wbPixels.length; i += 1) {
    if (lumas[i] >= p15 && lumas[i] <= p95) {
      litPixels.push(wbPixels[i]);
    }
  }
  const activePixels = litPixels.length >= 24 ? litPixels : wbPixels;

  // Cluster in CIE L*a*b* BEFORE exposure lifting so we measure true chroma accurately
  const rawClusters = kMeansLab(
    activePixels.map(([r, g, b]) => rgbToLab(r, g, b)),
    4,
    10
  );
  if (rawClusters.length === 0) {
    return { color: 'navy', secondaryColor: '', isPatterned: false };
  }

  // Patterned/striped/checkered shirts have high torso luminance spread (p90 - p25 >= 32)
  // Pick the brighter fabric base cluster instead of letting thin dark stripes/checks drag it to grey
  const hasStrongPatternContrast = p90 - p25 >= 32;
  const brightBase = rawClusters
    .filter((c) => c.share >= (hasStrongPatternContrast ? 0.20 : 0.30))
    .sort((a, b) => b.lab[0] - a.lab[0])[0];

  let baseCluster = rawClusters[0];
  if (brightBase && brightBase.lab[0] >= baseCluster.lab[0] + 6 && (hasStrongPatternContrast || brightBase.share >= 0.34)) {
    baseCluster = brightBase;
  }

  // Exposure lift ONLY for underexposed light garments:
  // - Neutral/near-neutral light shirts (chroma < 8.5, p85 >= 145): lift toward daylight off-white/cream
  // - Colored mid-tone shirts (sage green, peach, beige, light pink): gentle cap so sage doesn't turn mint!
  const baseChroma = Math.sqrt(baseCluster.lab[1] * baseCluster.lab[1] + baseCluster.lab[2] * baseCluster.lab[2]);
  let liftedLab = baseCluster.lab;
  if (p85 >= 145 && p85 < 218) {
    const rawGain = 226 / p85;
    const gain = baseChroma < 8.5 ? Math.min(1.32, rawGain) : Math.min(1.06, rawGain);
    if (gain > 1.01) {
      const liftedRgb = activePixels
        .filter((px) => {
          const pl = rgbToLab(px[0], px[1], px[2]);
          return deltaE2000(pl, baseCluster.lab) < 10;
        })
        .map(([r, g, b]) => rgbToLab(clampByte(r * gain), clampByte(g * gain), clampByte(b * gain)));
      if (liftedRgb.length > 0) {
        liftedLab = [
          liftedRgb.reduce((s, x) => s + x[0], 0) / liftedRgb.length,
          liftedRgb.reduce((s, x) => s + x[1], 0) / liftedRgb.length,
          liftedRgb.reduce((s, x) => s + x[2], 0) / liftedRgb.length,
        ];
      }
    }
  }

  let color = nearestColorFromLab(liftedLab);
  // Final anti-grey/anti-lavender safeguard for genuinely pale neutral/cream/patterned fabrics in dim indoor light
  const liftedChroma = Math.sqrt(liftedLab[1] * liftedLab[1] + liftedLab[2] * liftedLab[2]);
  if (
    liftedLab[0] >= 78 &&
    liftedChroma < 9 &&
    (color === 'silver' || color === 'light grey' || color === 'grey' || color === 'lavender')
  ) {
    color = liftedLab[2] >= 3.5 ? 'cream' : liftedLab[0] >= 89 ? 'white' : 'off-white';
  }

  // Detect meaningful contrasting secondary color (stripes/checks/pattern)
  let secondaryColor = '';
  let isPatterned = false;
  for (const c of rawClusters) {
    if (c === baseCluster) continue;
    if (c.share >= 0.12 && deltaE2000(baseCluster.lab, c.lab) >= 16) {
      const candidate = nearestColorFromLab(c.lab);
      if (candidate !== color) {
        secondaryColor = candidate;
        isPatterned = true;
        break;
      }
    }
  }

  return { color, secondaryColor, isPatterned };
}

export function inferCategoryFromFilename(filename = '') {
  const lower = filename.toLowerCase();
  if (/jacket|coat|blazer|overshirt|cardigan|hoodie|parka/.test(lower)) return 'outer';
  if (/jean|denim|trouser|pant|chino|skirt|short/.test(lower)) return 'bottom';
  if (/shoe|boot|sneaker|loafer|heel|sandal|flat/.test(lower)) return 'shoes';
  if (/kurta|saree|veshti|dhoti|lehenga|sherwani/.test(lower)) return 'traditional';
  if (/bag|tote|belt|scarf|hat|cap|watch/.test(lower)) return 'accessory';
  return 'top';
}

export function cleanGarmentName(filename = '') {
  const base = filename.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim();
  if (!base) return 'New wardrobe piece';
  return base.charAt(0).toUpperCase() + base.slice(1, 56);
}

export async function processGarmentImage(file, { skipCutout = false, maxDim = 760 } = {}) {
  const rawUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported image file.'));
    el.src = rawUrl;
  });

  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (Math.max(w, h) > maxDim) {
    const scale = maxDim / Math.max(w, h);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  // Estimate border background color from upper/side wall patches (avoiding bottom floor & top hanger)
  const wallAnchors = [
    [2, Math.floor(h * 0.2)],
    [w - 3, Math.floor(h * 0.2)],
    [2, Math.floor(h * 0.45)],
    [w - 3, Math.floor(h * 0.45)],
    [Math.floor(w * 0.15), 2],
    [Math.floor(w * 0.85), 2],
  ];
  let br = 0, bg = 0, bb = 0, samples = 0;
  const anchorRgbs = [];
  for (const [cx, cy] of wallAnchors) {
    const idx = (cy * w + cx) * 4;
    if (data[idx + 3] > 200) {
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      br += r; bg += g; bb += b;
      anchorRgbs.push([r, g, b]);
      samples += 1;
    }
  }

  // Only flood-remove if border anchors form a consistent bright plain wall/sheet
  // (keeps cream/beige shirts hanging on tan walls intact so cutout never eats the garment)
  let cutoutApplied = false;
  if (!skipCutout && samples >= 4) {
    br /= samples; bg /= samples; bb /= samples;
    const isPlainLight = (br + bg + bb) / 3 > 195;
    const maxAnchorSpread = Math.max(
      ...anchorRgbs.map(([r, g, b]) => Math.hypot(r - br, g - bg, b - bb))
    );
    if (isPlainLight && maxAnchorSpread < 38) {
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h * 2);
      let head = 0, tail = 0;
      const distSq = (idx) => {
        const dr = data[idx] - br;
        const dg = data[idx + 1] - bg;
        const db = data[idx + 2] - bb;
        return dr * dr + dg * dg + db * db;
      };
      const thrSq = 40 * 40;

      const push = (x, y) => {
        const p = y * w + x;
        if (!visited[p] && distSq(p * 4) < thrSq) {
          visited[p] = 1;
          queue[tail++] = p;
        }
      };

      for (let x = 0; x < w; x += 1) { push(x, 0); push(x, h - 1); }
      for (let y = 0; y < h; y += 1) { push(0, y); push(w - 1, y); }

      while (head < tail) {
        const p = queue[head++];
        const x = p % w;
        const y = (p - x) / w;
        data[p * 4 + 3] = 0;
        if (x > 0) push(x - 1, y);
        if (x < w - 1) push(x + 1, y);
        if (y > 0) push(x, y - 1);
        if (y < h - 1) push(x, y + 1);
      }
      ctx.putImageData(imageData, 0, 0);
      cutoutApplied = true;
    }
  }

  // Perceptual center-torso CIE Lab k-means color detection (ignores background, shadows & floor)
  const detected = detectGarmentColorFromImageData(data, w, h);
  let dataUrl = cutoutApplied ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88);
  if (dataUrl.length > 6_800_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  }
  const suggestedName = cleanGarmentName(file.name);
  const meta = inferGarmentMetadata(`${file.name} ${suggestedName}`);

  return {
    dataUrl,
    cutoutApplied,
    detectedColor: detected.color,
    detectedSecondaryColor: detected.secondaryColor || '',
    isPatterned: detected.isPatterned,
    suggestedCategory: meta.category,
    suggestedFormality: meta.formality,
    suggestedStyleTags: meta.styleTags,
    suggestedFabric: meta.fabric || null,
    suggestedNoIron: Boolean(meta.noIron),
    suggestedName,
  };
}
