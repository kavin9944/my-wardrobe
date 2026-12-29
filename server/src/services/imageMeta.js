import { assertSafeExternalUrl, detectImageType, saveValidatedImageBuffer } from '../security.js';
import { config } from '../config.js';

function inferTitleFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const seg = u.pathname.split('/').filter(Boolean).pop() || 'Imported garment';
    const clean = decodeURIComponent(seg)
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (!clean) return 'Imported garment';
    return clean.charAt(0).toUpperCase() + clean.slice(1, 60);
  } catch {
    return 'Imported garment';
  }
}

export async function fetchGarmentFromUrl(rawUrl) {
  const parsed = await assertSafeExternalUrl(rawUrl);
  const res = await fetch(parsed.toString(), {
    headers: {
      'User-Agent': 'DayrackBot/1.0 (+wardrobe-importer)',
      Accept: 'image/*, text/html;q=0.8',
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  });
  if (res.status >= 300 && res.status < 400) {
    throw new Error('Link redirected. Paste the direct image URL instead.');
  }
  if (!res.ok) {
    throw new Error(`Could not download link (HTTP ${res.status}).`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const ab = await res.arrayBuffer();
  const buffer = Buffer.from(ab);

  if (buffer.length > config.maxUploadBytes) {
    throw new Error('Remote file exceeds the 8 MB limit.');
  }

  // Direct image link
  if (contentType.startsWith('image/') || detectImageType(buffer)) {
    const saved = saveValidatedImageBuffer(buffer, config.uploadsDir, config.maxUploadBytes);
    return {
      title: inferTitleFromUrl(parsed.toString()),
      publicUrl: saved.publicUrl,
      sourceUrl: parsed.toString(),
    };
  }

  // HTML shop page — extract og:image and og:title safely
  if (contentType.includes('text/html')) {
    const html = buffer.toString('utf8').slice(0, 250_000);
    const ogImgMatch =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    if (!ogImgMatch?.[1]) {
      throw new Error('No product image found on that page. Paste a direct image link instead.');
    }
    const imgUrl = new URL(ogImgMatch[1], parsed).toString();
    const safeImg = await assertSafeExternalUrl(imgUrl);
    const imgRes = await fetch(safeImg.toString(), {
      headers: { 'User-Agent': 'DayrackBot/1.0', Accept: 'image/*' },
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    if (!imgRes.ok) {
      throw new Error('Could not fetch the product image from that page.');
    }
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    const saved = saveValidatedImageBuffer(imgBuf, config.uploadsDir, config.maxUploadBytes);
    const titleMatch =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const rawTitle = (titleMatch?.[1] || inferTitleFromUrl(parsed.toString())).replace(/\s+/g, ' ').trim();
    return {
      title: rawTitle.slice(0, 80),
      publicUrl: saved.publicUrl,
      sourceUrl: parsed.toString(),
    };
  }

  throw new Error('Unsupported link content type. Paste an image URL or shop page link.');
}
