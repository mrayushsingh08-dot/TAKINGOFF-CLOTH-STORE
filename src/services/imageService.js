'use strict';
/**
 * Product image storage.
 *  - If Cloudinary credentials are set: images are uploaded to Cloudinary (permanent).
 *  - Otherwise: saved in the local uploads folder (fine for testing, but it disappears on
 *    hosting platforms with temporary disks!).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../config');
const { HttpError } = require('../lib/http');

function detectImageType(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', mime: 'image/jpeg' };
  if (buf.length > 12 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: '.png', mime: 'image/png' };
  }
  if (buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') {
    return { ext: '.webp', mime: 'image/webp' };
  }
  return null;
}

function checkImage(file) {
  const type = detectImageType(file.data);
  if (!type) throw new HttpError(400, `"${file.filename}" is not a supported image. Please use JPG, PNG or WebP.`);
  if (file.data.length > config.upload.maxImageBytes) {
    throw new HttpError(400, `"${file.filename}" is too large. Maximum size is ${Math.round(config.upload.maxImageBytes / 1048576)} MB per photo.`);
  }
  return type;
}

function cloudinarySignature(params, secret) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(toSign + secret).digest('hex');
}

async function uploadToCloudinary(file, type) {
  const { cloudName, apiKey, apiSecret, folder, apiBase } = config.cloudinary;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = cloudinarySignature({ folder, timestamp }, apiSecret);

  const form = new FormData();
  form.append('file', new Blob([file.data], { type: type.mime }), `product${type.ext}`);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);

  let res;
  try {
    res = await fetch(`${apiBase}/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    console.error('Cloudinary upload failed:', err.message);
    throw new HttpError(502, 'Could not reach the image storage service. Please try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.secure_url) {
    const reason = data && data.error && data.error.message ? `: ${data.error.message}` : '';
    console.error('Cloudinary upload rejected:', res.status, reason);
    throw new HttpError(502, `Image upload failed${reason}`);
  }
  return { url: data.secure_url, publicId: data.public_id };
}

async function saveLocally(file, type) {
  await fs.promises.mkdir(config.uploadDir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${type.ext}`;
  await fs.promises.writeFile(path.join(config.uploadDir, name), file.data);
  return { url: `/uploads/${name}`, publicId: null };
}

/** Validates and stores one image. Returns { url, publicId }. */
async function storeImage(file) {
  const type = checkImage(file);
  if (config.cloudinary.enabled) return uploadToCloudinary(file, type);
  if (config.isServerless) {
    // Vercel's disk is read-only/temporary: a photo saved there would be lost (or fail), so refuse clearly.
    throw new HttpError(503, 'Photo storage is not set up. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in Vercel > Settings > Environment Variables and redeploy.');
  }
  return saveLocally(file, type);
}

/** Validates all files first (so a bad file does not leave half-uploaded images). */
async function storeImages(files) {
  files.forEach(checkImage);
  const stored = [];
  try {
    for (const file of files) stored.push(await storeImage(file));
  } catch (err) {
    await removeImages(stored.map((s) => ({ image_url: s.url, public_id: s.publicId })));
    throw err;
  }
  return stored;
}

async function removeImage(image) {
  try {
    if (image.public_id && config.cloudinary.enabled) {
      const { cloudName, apiKey, apiSecret, apiBase } = config.cloudinary;
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = cloudinarySignature({ public_id: image.public_id, timestamp }, apiSecret);
      const body = new URLSearchParams({ public_id: image.public_id, timestamp: String(timestamp), api_key: apiKey, signature });
      await fetch(`${apiBase}/v1_1/${cloudName}/image/destroy`, { method: 'POST', body, signal: AbortSignal.timeout(20000) });
    } else if (image.image_url && image.image_url.startsWith('/uploads/')) {
      const file = path.basename(image.image_url);
      await fs.promises.unlink(path.join(config.uploadDir, file));
    }
  } catch (err) {
    console.warn('Could not delete old image (ignored):', err.message);
  }
}

async function removeImages(images) {
  await Promise.all(images.map(removeImage));
}

module.exports = { storeImages, removeImages, detectImageType, cloudinarySignature };
