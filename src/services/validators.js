'use strict';
/** Input validation. Every value from the browser is treated as untrusted. */
const config = require('../config');

const stripControl = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

function cleanLine(value, max) {
  if (typeof value !== 'string') return '';
  return stripControl(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return stripControl(value.replace(/\r\n/g, '\n')).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

/** Accepts 1299, "1299" or "1,299". Rejects decimals and negatives. */
function wholeNumber(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  if (typeof value !== 'string') return NaN;
  const t = value.replace(/,/g, '').trim();
  return /^\d{1,9}$/.test(t) ? Number(t) : NaN;
}

const truthy = (v) => v === true || v === 'true' || v === '1' || v === 'on' || v === 1;

function validateProductInput(fields) {
  const errors = {};

  const name = cleanLine(fields.name, 150);
  if (name.length < 2) errors.name = 'Enter a product name (at least 2 characters).';

  const description = cleanText(fields.description || '', 2000);

  const category = cleanLine(fields.category, 60);
  if (!config.categories.includes(category)) errors.category = 'Choose a category from the list.';

  const sellingPrice = wholeNumber(fields.sellingPrice);
  if (!(sellingPrice >= 1 && sellingPrice <= 1000000)) errors.sellingPrice = 'Enter the selling price in whole rupees (1 - 10,00,000).';

  let mrp;
  const mrpRaw = fields.mrp === undefined || fields.mrp === null ? '' : String(fields.mrp).trim();
  if (mrpRaw === '') {
    mrp = sellingPrice; // MRP is optional: same as selling price
  } else {
    mrp = wholeNumber(mrpRaw);
    if (!(mrp >= 1 && mrp <= 1000000)) errors.mrp = 'Enter MRP in whole rupees.';
  }
  if (!errors.sellingPrice && !errors.mrp && mrp < sellingPrice) errors.mrp = 'MRP cannot be lower than the selling price.';

  let sizes = [];
  try {
    const parsed = typeof fields.sizes === 'string' ? JSON.parse(fields.sizes) : fields.sizes;
    if (!Array.isArray(parsed)) throw new Error('not an array');
    const seen = new Set();
    for (const entry of parsed) {
      const size = String(entry && entry.size).toUpperCase();
      const stock = wholeNumber(entry && entry.stock);
      if (!config.sizes.includes(size)) throw new Error(`Unknown size ${size}`);
      if (seen.has(size)) throw new Error(`Size ${size} is listed twice`);
      if (!(stock >= 0 && stock <= 100000)) throw new Error(`Enter a valid stock number for size ${size}`);
      seen.add(size);
      sizes.push({ size, stock });
    }
    if (sizes.length === 0) errors.sizes = 'Add at least one size.';
  } catch (err) {
    errors.sizes = err.message && !/JSON|not an array/.test(err.message) ? err.message : 'Sizes are invalid.';
    sizes = [];
  }

  return {
    errors,
    value: {
      name,
      description,
      category,
      sellingPrice,
      mrp,
      sizes,
      isFeatured: truthy(fields.isFeatured),
      isSoldOut: truthy(fields.isSoldOut),
    },
  };
}

function normaliseMobile(input) {
  let digits = String(input || '').replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}\s.'-]{1,79}$/u;
const CITY_RE = /^[\p{L}\p{M}][\p{L}\p{M}\s.'()-]{1,59}$/u;

function validateCustomer(input) {
  const errors = {};
  const source = input && typeof input === 'object' ? input : {};

  const fullName = cleanLine(source.fullName, 80);
  if (!NAME_RE.test(fullName)) errors.fullName = 'Please enter your full name.';

  const mobile = normaliseMobile(source.mobile);
  if (!mobile) errors.mobile = 'Enter a valid 10-digit mobile number.';

  const address = cleanText(source.address || '', 300).replace(/\n+/g, ', ');
  if (address.length < 10) errors.address = 'Please enter your complete delivery address.';

  const city = cleanLine(source.city, 60);
  if (!CITY_RE.test(city)) errors.city = 'Please enter your city.';

  const state = cleanLine(source.state, 60);
  if (!config.states.includes(state)) errors.state = 'Please choose your state.';

  const pincode = String(source.pincode || '').trim();
  if (!/^[1-9]\d{5}$/.test(pincode)) errors.pincode = 'Enter a valid 6-digit PIN code.';

  return { errors, value: { fullName, mobile, address, city, state, pincode } };
}

/** Validates cart/order lines. Returns merged lines (same product + size are added together). */
function validateItems(items, { allowEmpty = false } = {}) {
  if (!Array.isArray(items)) return { error: 'Cart items are missing.' };
  if (items.length === 0) return allowEmpty ? { items: [] } : { error: 'Your cart is empty.' };
  if (items.length > 40) return { error: 'Too many items in the cart.' };

  const merged = new Map();
  for (const raw of items) {
    const productId = wholeNumber(raw && raw.productId);
    const size = String((raw && raw.size) || '').toUpperCase();
    const quantity = wholeNumber(raw && raw.quantity);
    if (!(productId >= 1) || !config.sizes.includes(size) || !(quantity >= 1)) {
      return { error: 'One of the cart items is invalid. Please review your cart.' };
    }
    const key = `${productId}:${size}`;
    merged.set(key, { productId, size, quantity: Math.min(100, (merged.get(key)?.quantity || 0) + quantity) });
  }
  const list = [...merged.values()];
  if (list.some((i) => i.quantity > 20)) return { error: 'You can order at most 20 pieces of one item at a time.' };
  return { items: list };
}

function validateOrderStatus(status) {
  return config.orderStatuses.includes(status) ? status : null;
}

module.exports = {
  cleanLine,
  cleanText,
  wholeNumber,
  truthy,
  validateProductInput,
  validateCustomer,
  validateItems,
  validateOrderStatus,
  normaliseMobile,
};
