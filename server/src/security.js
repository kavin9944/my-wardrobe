import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
]);

export function isPrivateIp(ip) {
  if (!net.isIP(ip)) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }
  if (lower.startsWith('::ffff:')) {
    return isPrivateIp(lower.slice(7));
  }
  return false;
}

export async function assertSafeExternalUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    throw new Error('Please enter a valid http:// or https:// link.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http:// and https:// links are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Links with embedded credentials are not allowed.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || BLOCKED_HOSTS.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Internal or local addresses cannot be fetched.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Private network addresses cannot be fetched.');
    }
    return parsed;
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('Could not resolve that domain name.');
  }
  if (!records || records.length === 0) {
    throw new Error('Could not resolve that domain name.');
  }
  for (const r of records) {
    if (isPrivateIp(r.address)) {
      throw new Error('That domain resolves to a restricted network address.');
    }
  }
  return parsed;
}

export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { mime: 'image/png', ext: 'png' };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  // GIF: GIF87a / GIF89a
  const gif = buffer.subarray(0, 6).toString('ascii');
  if (gif === 'GIF87a' || gif === 'GIF89a') {
    return { mime: 'image/gif', ext: 'gif' };
  }
  return null;
}

export function saveValidatedDataUrl(dataUrl, uploadsDir, maxBytes = 8 * 1024 * 1024) {
  const match = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl || ''));
  if (!match) {
    throw new Error('Image must be a valid PNG, JPEG, WebP, or GIF file.');
  }
  const buffer = Buffer.from(match[1], 'base64');
  if (buffer.length > maxBytes) {
    throw new Error('Image exceeds the 8 MB upload limit.');
  }
  const detected = detectImageType(buffer);
  if (!detected) {
    throw new Error('File contents do not match a valid image format.');
  }
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const fullPath = path.join(uploadsDir, filename);
  fs.writeFileSync(fullPath, buffer);
  return { filename, publicUrl: `/uploads/${filename}`, mime: detected.mime, size: buffer.length };
}

export function saveValidatedImageBuffer(buffer, uploadsDir, maxBytes = 8 * 1024 * 1024) {
  if (buffer.length > maxBytes) {
    throw new Error('Image exceeds the 8 MB limit.');
  }
  const detected = detectImageType(buffer);
  if (!detected) {
    throw new Error('Downloaded file is not a supported image (PNG, JPEG, WebP, or GIF).');
  }
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const fullPath = path.join(uploadsDir, filename);
  fs.writeFileSync(fullPath, buffer);
  return { filename, publicUrl: `/uploads/${filename}`, mime: detected.mime, size: buffer.length };
}

export function safeDeleteUpload(publicUrl, uploadsDir) {
  if (!publicUrl || !publicUrl.startsWith('/uploads/')) return;
  const base = path.basename(publicUrl);
  const resolved = path.resolve(uploadsDir, base);
  if (!resolved.startsWith(path.resolve(uploadsDir))) return;
  try {
    if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
  } catch {
    // ignore cleanup errors
  }
}

export function createRateLimiter({ windowMs = 60_000, max = 30 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const entry = hits.get(key);
    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    return next();
  };
}
