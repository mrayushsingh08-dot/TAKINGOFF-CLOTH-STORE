'use strict';
/** Customer checkout. */
const config = require('../config');
const orders = require('../services/orderService');
const { json, HttpError, readJson } = require('../lib/http');
const { validateCustomer, validateItems, cleanText } = require('../services/validators');
const RateLimiter = require('../lib/rateLimiter');
const { clientIp } = require('../middleware/security');

// Default 10 orders per 10 minutes per visitor: plenty for a real customer, blocks scripts.
const orderLimiter = new RateLimiter({ windowMs: 10 * 60 * 1000, max: config.orderLimit });

exports.createOrder = async (ctx) => {
  const limit = orderLimiter.consume(clientIp(ctx.req));
  if (!limit.allowed) {
    ctx.res.setHeader('Retry-After', String(limit.retryAfter));
    throw new HttpError(429, 'Too many orders from this device. Please wait a few minutes or contact the shop.');
  }

  const body = await readJson(ctx.req);

  // Hidden "website" field: real people never fill it, bots usually do.
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    throw new HttpError(400, 'Could not place the order.');
  }

  const { errors, value: customer } = validateCustomer(body.customer);
  if (Object.keys(errors).length) throw new HttpError(400, 'Please check your details.', errors);

  const checked = validateItems(body.items);
  if (checked.error) throw new HttpError(400, checked.error);

  const paymentMethod = Object.keys(config.paymentMethods).includes(body.paymentMethod) ? body.paymentMethod : 'COD';
  const notes = cleanText(body.notes || '', 300);

  const orderId = await orders.place({ customer, items: checked.items, paymentMethod, notes });
  const order = await orders.getById(orderId);
  delete order.whatsappLink; // that link is for the shop owner only
  json(ctx.res, 201, { order });
};
