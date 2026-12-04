'use strict';
/** Public catalogue endpoints (no login needed). */
const config = require('../config');
const products = require('../services/productService');
const { json, HttpError, readJson } = require('../lib/http');
const { toWhatsAppNumber } = require('../services/phone');
const { validateItems, cleanLine, wholeNumber } = require('../services/validators');

exports.getConfig = (ctx) => {
  const s = config.shop;
  json(ctx.res, 200, {
    shopName: s.name,
    tagline: s.tagline,
    phone: s.phone,
    whatsappNumber: toWhatsAppNumber(s.whatsapp, s.countryCode),
    upiId: s.upiId,
    categories: config.categories,
    sizes: config.sizes,
    states: config.states,
    paymentMethods: config.paymentMethods,
  });
};

exports.listProducts = async (ctx) => {
  const q = ctx.query;
  const sort = ['newest', 'price_asc', 'price_desc'].includes(q.sort) ? q.sort : 'newest';
  const limit = Math.min(Math.max(wholeNumber(q.limit) || 60, 1), 100);
  const excludeId = wholeNumber(q.exclude);
  const result = await products.list({
    search: cleanLine(q.q || q.search || '', 60),
    category: cleanLine(q.category || '', 60),
    sort,
    featured: q.featured === '1',
    limit,
    excludeId: Number.isFinite(excludeId) ? excludeId : null,
  });
  json(ctx.res, 200, { products: result, total: result.length });
};

exports.getProduct = async (ctx) => {
  const id = wholeNumber(ctx.params.id);
  const product = Number.isFinite(id) ? await products.get(id) : null;
  if (!product) throw new HttpError(404, 'Product not found.');
  json(ctx.res, 200, { product });
};

exports.listCategories = async (ctx) => json(ctx.res, 200, { categories: await products.categories() });

exports.validateCart = async (ctx) => {
  const body = await readJson(ctx.req);
  const checked = validateItems(body.items, { allowEmpty: true });
  if (checked.error) throw new HttpError(400, checked.error);
  json(ctx.res, 200, await products.priceCart(checked.items));
};
