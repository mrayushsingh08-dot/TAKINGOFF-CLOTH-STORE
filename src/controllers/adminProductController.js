'use strict';
/** Admin: product management (including photo upload). */
const config = require('../config');
const products = require('../services/productService');
const images = require('../services/imageService');
const { json, HttpError, readJson } = require('../lib/http');
const { readMultipart } = require('../lib/multipart');
const { validateProductInput, wholeNumber, truthy, cleanLine } = require('../services/validators');

// Room for the maximum number of photos plus the text fields.
const MAX_FORM_BYTES = config.upload.maxImagesPerProduct * config.upload.maxImageBytes + 1024 * 1024;

function productId(ctx) {
  const id = wholeNumber(ctx.params.id);
  if (!(id >= 1)) throw new HttpError(404, 'Product not found.');
  return id;
}

function parseIdList(value) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isInteger) : [];
  } catch {
    return [];
  }
}

function failValidation(errors) {
  const first = Object.values(errors)[0];
  throw new HttpError(400, first, errors);
}

exports.list = async (ctx) => {
  const result = await products.list({
    search: cleanLine(ctx.query.q || '', 60),
    limit: 500,
    admin: true,
  });
  json(ctx.res, 200, { products: result, categories: config.categories, sizes: config.sizes });
};

exports.get = async (ctx) => {
  const product = await products.get(productId(ctx), { admin: true });
  if (!product) throw new HttpError(404, 'Product not found.');
  json(ctx.res, 200, { product });
};

exports.create = async (ctx) => {
  const { fields, files } = await readMultipart(ctx.req, MAX_FORM_BYTES);
  const { errors, value } = validateProductInput(fields);
  if (Object.keys(errors).length) failValidation(errors);

  const photos = files.filter((f) => f.field === 'images');
  if (photos.length < 1) throw new HttpError(400, 'Please add at least one product photo.', { images: 'Please add at least one product photo.' });
  if (photos.length > config.upload.maxImagesPerProduct) {
    throw new HttpError(400, `You can upload at most ${config.upload.maxImagesPerProduct} photos.`);
  }

  const stored = await images.storeImages(photos);
  try {
    const id = await products.create(value, stored);
    json(ctx.res, 201, { product: await products.get(id, { admin: true }) });
  } catch (err) {
    await images.removeImages(stored.map((s) => ({ image_url: s.url, public_id: s.publicId })));
    throw err;
  }
};

exports.update = async (ctx) => {
  const id = productId(ctx);
  if (!(await products.get(id))) throw new HttpError(404, 'Product not found.');
  const { fields, files } = await readMultipart(ctx.req, MAX_FORM_BYTES);
  const { errors, value } = validateProductInput(fields);
  if (Object.keys(errors).length) failValidation(errors);

  const photos = files.filter((f) => f.field === 'images');
  const stored = await images.storeImages(photos);
  try {
    const removed = await products.update(id, value, { newImages: stored, removeImageIds: parseIdList(fields.removeImageIds) });
    await images.removeImages(removed); // delete from Cloudinary / disk after the DB change succeeded
    json(ctx.res, 200, { product: await products.get(id, { admin: true }) });
  } catch (err) {
    await images.removeImages(stored.map((s) => ({ image_url: s.url, public_id: s.publicId })));
    throw err;
  }
};

exports.setSoldOut = async (ctx) => {
  const id = productId(ctx);
  const body = await readJson(ctx.req);
  await products.setSoldOut(id, truthy(body.soldOut));
  json(ctx.res, 200, { product: await products.get(id, { admin: true }) });
};

exports.makeCover = async (ctx) => {
  const id = productId(ctx);
  const imageId = wholeNumber(ctx.params.imageId);
  await products.makeCover(id, imageId);
  json(ctx.res, 200, { product: await products.get(id, { admin: true }) });
};

exports.remove = async (ctx) => {
  const removedImages = await products.remove(productId(ctx));
  await images.removeImages(removedImages);
  json(ctx.res, 200, { ok: true });
};
