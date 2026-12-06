'use strict';
/**
 * Central configuration. Everything comes from environment variables (.env file).
 * No secrets are hard-coded anywhere in the project.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  try {
    process.loadEnvFile(envFile);
  } catch (err) {
    console.warn(`Could not read .env file: ${err.message}`);
  }
}

const env = process.env;
const str = (key, fallback = '') => (env[key] && env[key].trim() !== '' ? env[key].trim() : fallback);
const int = (key, fallback) => {
  const n = parseInt(env[key], 10);
  return Number.isFinite(n) ? n : fallback;
};
const bool = (key, fallback = false) => {
  const v = (env[key] || '').trim().toLowerCase();
  if (!v) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v);
};

const dataDir = path.resolve(ROOT, str('DATA_DIR', 'data'));

// Vercel sets VERCEL=1 inside its serverless functions. There the disk is read-only.
const onVercel = Boolean(env.VERCEL);

// Which database to use:
//  - DB_DRIVER=sqlite | postgres forces a choice.
//  - Otherwise: Vercel + DATABASE_URL => Neon/PostgreSQL, everything else (your PC) => SQLite.
// A DATABASE_URL in your local .env therefore does NOT switch your PC away from SQLite.
const requestedDriver = str('DB_DRIVER').toLowerCase();
const dbDriver = ['postgres', 'postgresql', 'pg'].includes(requestedDriver)
  ? 'postgres'
  : requestedDriver === 'sqlite'
    ? 'sqlite'
    : onVercel && str('DATABASE_URL')
      ? 'postgres'
      : 'sqlite';

// Cloudinary: either three variables or a single CLOUDINARY_URL
let cloudName = str('CLOUDINARY_CLOUD_NAME');
let apiKey = str('CLOUDINARY_API_KEY');
let apiSecret = str('CLOUDINARY_API_SECRET');
const cloudinaryUrl = str('CLOUDINARY_URL');
if ((!cloudName || !apiKey || !apiSecret) && cloudinaryUrl) {
  const m = /^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/.exec(cloudinaryUrl);
  if (m) [, apiKey, apiSecret, cloudName] = m;
}

const config = {
  ROOT,
  env: str('NODE_ENV', 'development'),
  isProd: str('NODE_ENV') === 'production',
  port: int('PORT', 3000),
  host: str('HOST', '0.0.0.0'),
  // On Vercel the app always sits behind Vercel's proxy, so it is always trusted there
  // (even if TRUST_PROXY=false was copied over from a local .env file).
  trustProxy: onVercel || bool('TRUST_PROXY', false),
  isServerless: onVercel,

  db: {
    driver: dbDriver,
    url: str('DATABASE_URL'),
    schema: str('PG_SCHEMA'), // optional: keep all tables in this PostgreSQL schema (used by tests)
    poolMax: int('PG_POOL_MAX', 5),
  },

  dataDir,
  dbPath: path.resolve(ROOT, str('DB_PATH', path.join(dataDir, 'store.db'))),
  uploadDir: path.resolve(ROOT, str('UPLOAD_DIR', path.join(dataDir, 'uploads'))),
  publicDir: path.join(ROOT, 'public'),
  pagesDir: path.join(ROOT, 'pages'),
  adminDir: path.join(ROOT, 'admin'),

  shop: {
    name: str('SHOP_NAME', 'Thread & Co.'),
    tagline: str('SHOP_TAGLINE', 'Thoughtfully made everyday clothing'),
    phone: str('SHOP_PHONE', '+91 98765 43210'),
    whatsapp: str('SHOP_WHATSAPP', '9876543210'),
    email: str('SHOP_EMAIL', 'hello@example.com'),
    address: str('SHOP_ADDRESS', 'Shop No. 12, Main Market, Your City, Your State - 000000'),
    hours: str('SHOP_HOURS', 'Mon - Sat, 10:00 AM - 8:00 PM'),
    instagram: str('SHOP_INSTAGRAM', ''),
    facebook: str('SHOP_FACEBOOK', ''),
    upiId: str('SHOP_UPI_ID', ''),
    countryCode: str('COUNTRY_CODE', '91').replace(/\D/g, '') || '91',
    heroImage: str('HERO_IMAGE', '/img/hero.png'),
    heroTitle: str('HERO_TITLE', 'Clothing made to be lived in.'),
    heroSubtitle: str(
      'HERO_SUBTITLE',
      'Simple, well-cut everyday wear. Choose your size, order in minutes, pay on delivery.'
    ),
  },

  cloudinary: {
    cloudName,
    apiKey,
    apiSecret,
    folder: str('CLOUDINARY_FOLDER', 'clothing-store'),
    apiBase: str('CLOUDINARY_API_BASE', 'https://api.cloudinary.com'),
    enabled: Boolean(cloudName && apiKey && apiSecret),
  },

  upload: {
    maxImageBytes: int('MAX_IMAGE_MB', 5) * 1024 * 1024,
    maxImagesPerProduct: 8,
  },

  session: {
    cookieName: 'sid',
    ttlHours: int('SESSION_HOURS', 12),
  },

  // Orders allowed per visitor IP per 10 minutes (blocks scripts, fine for real customers)
  orderLimit: int('ORDER_LIMIT', 10),

  login: {
    maxAttempts: int('LOGIN_MAX_ATTEMPTS', 5),
    windowMinutes: int('LOGIN_WINDOW_MINUTES', 15),
  },

  bootstrapAdmin: {
    username: str('ADMIN_USERNAME'),
    password: env.ADMIN_PASSWORD || '',
  },

  // Edit this list to change the categories offered in the admin panel.
  categories: [
    'T-Shirts',
    'Shirts',
    'Kurtas',
    'Jeans & Trousers',
    'Shorts',
    'Dresses',
    'Jackets & Hoodies',
    'Accessories',
  ],
  sizes: ['S', 'M', 'L', 'XL', 'XXL'],
  orderStatuses: ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'],
  paymentMethods: {
    COD: 'Cash on Delivery',
    WHATSAPP_UPI: 'UPI / WhatsApp confirmation',
  },
  states: [
    'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
    'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
    'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
    'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
    'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
    'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh',
    'Lakshadweep', 'Puducherry',
  ],
};

module.exports = config;
