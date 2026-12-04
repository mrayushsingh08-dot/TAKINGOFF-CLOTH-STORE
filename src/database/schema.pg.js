'use strict';

/**
 * PostgreSQL (Neon) schema: the same tables as schema.js (SQLite), translated:
 *   INTEGER PRIMARY KEY AUTOINCREMENT -> SERIAL
 *   TEXT timestamps 'datetime(now)'   -> TIMESTAMPTZ DEFAULT NOW()
 *   sessions.expires_at (ms since 1970) -> BIGINT (too big for a 32-bit INTEGER)
 *   TEXT ... COLLATE NOCASE           -> unique index on lower(username)
 * Prices are still whole rupees (INTEGER). Safe to run many times (IF NOT EXISTS).
 * The LAST statement (idx_items_order) doubles as the "schema is complete" marker.
 */
module.exports = `
CREATE TABLE IF NOT EXISTS admin (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_username_ci ON admin (lower(username));

CREATE TABLE IF NOT EXISTS sessions (
  id_hash    TEXT PRIMARY KEY,
  admin_id   INTEGER NOT NULL REFERENCES admin(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
  description   TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL,
  mrp           INTEGER NOT NULL CHECK (mrp > 0),
  selling_price INTEGER NOT NULL CHECK (selling_price > 0),
  is_featured   INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
  is_sold_out   INTEGER NOT NULL DEFAULT 0 CHECK (is_sold_out IN (0, 1)),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (selling_price <= mrp)
);

CREATE TABLE IF NOT EXISTS product_images (
  id         SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  image_url  TEXT NOT NULL,
  public_id  TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_variants (
  id             SERIAL PRIMARY KEY,
  product_id     INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  size           TEXT NOT NULL CHECK (size IN ('S', 'M', 'L', 'XL', 'XXL')),
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  UNIQUE (product_id, size)
);

CREATE TABLE IF NOT EXISTS customers (
  id         SERIAL PRIMARY KEY,
  full_name  TEXT NOT NULL,
  mobile     TEXT NOT NULL,
  address    TEXT NOT NULL,
  city       TEXT NOT NULL,
  state      TEXT NOT NULL,
  pincode    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id             SERIAL PRIMARY KEY,
  order_number   TEXT NOT NULL UNIQUE,
  customer_id    INTEGER NOT NULL REFERENCES customers(id),
  subtotal       INTEGER NOT NULL CHECK (subtotal >= 0),
  total_amount   INTEGER NOT NULL CHECK (total_amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'COD' CHECK (payment_method IN ('COD', 'WHATSAPP_UPI')),
  order_status   TEXT NOT NULL DEFAULT 'Pending'
                 CHECK (order_status IN ('Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled')),
  notes          TEXT NOT NULL DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- product_id may become NULL if the product is deleted later; name/price are snapshots.
CREATE TABLE IF NOT EXISTS order_items (
  id            SERIAL PRIMARY KEY,
  order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id    INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_name  TEXT NOT NULL,
  selected_size TEXT NOT NULL,
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  unit_price    INTEGER NOT NULL CHECK (unit_price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_created  ON products(created_at);
CREATE INDEX IF NOT EXISTS idx_images_product    ON product_images(product_id);
CREATE INDEX IF NOT EXISTS idx_variants_product  ON product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_orders_created    ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status     ON orders(order_status);
CREATE INDEX IF NOT EXISTS idx_items_order       ON order_items(order_id);
`;
