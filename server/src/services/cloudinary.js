// Zero-dependency Cloudinary uploader & deleter using the signed REST API.
// Activated automatically when CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY,
// and CLOUDINARY_API_SECRET are set in the environment. Otherwise returns null
// so callers fall back to local disk uploads (server/uploads/).
import crypto from 'node:crypto';

export function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

function signParams(params, apiSecret) {
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
}

export async function uploadDataUrlToCloudinary(dataUrl, { folder = 'my-wardrobe' } = {}) {
  if (!isCloudinaryConfigured()) return null;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET.trim();
  const timestamp = Math.floor(Date.now() / 1000);

  const signature = signParams({ folder, timestamp }, apiSecret);
  const form = new FormData();
  form.append('file', dataUrl);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloudinary upload failed (HTTP ${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = await res.json();
  if (!data?.secure_url || !data?.public_id) {
    throw new Error('Cloudinary did not return a secure image URL.');
  }

  return {
    secureUrl: data.secure_url,
    publicId: data.public_id,
  };
}

export async function deleteFromCloudinary(publicId) {
  if (!publicId || !isCloudinaryConfigured()) return false;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET.trim();
  const timestamp = Math.floor(Date.now() / 1000);

  const signature = signParams({ public_id: publicId, timestamp }, apiSecret);
  const form = new FormData();
  form.append('public_id', publicId);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('signature', signature);

  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(10000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
