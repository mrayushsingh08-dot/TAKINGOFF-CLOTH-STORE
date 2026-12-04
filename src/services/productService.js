'use strict';
const config = require('../config');
const { getDb, transaction, iso } = require('../database/connection');
const { HttpError } = require('../lib/http');

const NEW_DAYS = 30;

function placeholders(n) {
  return new Array(n).fill('?').join(',');
}

function likePattern(text) {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

async function loadRelations(db, ids) {
  const images = new Map();
  const variants = new Map();
  if (ids.length === 0) return { images, variants };
  // Two independent queries: run them at the same time (saves one database round trip).
  const [imgRows, varRows] = await Promise.all([
    db.all(`SELECT id, product_id, image_url, public_id, sort_order FROM product_images WHERE product_id IN (${placeholders(ids.length)}) ORDER BY sort_order, id`, ids),
    db.all(`SELECT id, product_id, size, stock_quantity FROM product_variants WHERE product_id IN (${placeholders(ids.length)})`, ids),
  ]);
  for (const row of imgRows) {
    if (!images.has(row.product_id)) images.set(row.product_id, []);
    images.get(row.product_id).push(row);
  }
  for (const row of varRows) {
    if (!variants.has(row.product_id)) variants.set(row.product_id, []);
    variants.get(row.product_id).push(row);
  }
  return { images, variants };
}

function shape(row, imageRows = [], variantRows = [], { admin = false } = {}) {
  const sizes = config.sizes
    .map((size) => variantRows.find((v) => v.size === size))
    .filter(Boolean)
    .map((v) => ({
      size: v.size,
      stock: v.stock_quantity,
      available: !row.is_sold_out && v.stock_quantity > 0, // zero stock => size unavailable automatically
    }));
  const anyAvailable = sizes.some((s) => s.available);
  const discountPercent = row.mrp > row.selling_price ? Math.round(((row.mrp - row.selling_price) / row.mrp) * 100) : 0;
  const ageDays = (Date.now() - new Date(iso(row.created_at)).getTime()) / 86400000;

  const product = {
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    mrp: row.mrp,
    sellingPrice: row.selling_price,
    discountPercent,
    images: imageRows.map((i) => i.image_url),
    sizes,
    soldOut: !anyAvailable,
    isFeatured: Boolean(row.is_featured),
    isNew: ageDays <= NEW_DAYS,
    createdAt: iso(row.created_at),
  };
  if (admin) {
    product.markedSoldOut = Boolean(row.is_sold_out);
    product.imageDetails = imageRows.map((i) => ({ id: i.id, url: i.image_url }));
    product.updatedAt = iso(row.updated_at);
    product.totalStock = sizes.reduce((sum, s) => sum + s.stock, 0);
  }
  return product;
}

const SORTS = {
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'p.selling_price ASC, p.id DESC',
  price_desc: 'p.selling_price DESC, p.id DESC',
};

async function list({ search = '', category = '', sort = 'newest', featured = false, limit = 60, excludeId = null, admin = false } = {}) {
  const db = await getDb();
  const where = [];
  const params = [];
  if (search) {
    where.push(`(p.name ${db.like} ? ESCAPE '\\' OR p.category ${db.like} ? ESCAPE '\\' OR p.description ${db.like} ? ESCAPE '\\')`);
    const pattern = likePattern(search);
    params.push(pattern, pattern, pattern);
  }
  if (category) {
    where.push('p.category = ?');
    params.push(category);
  }
  if (featured) where.push('p.is_featured = 1');
  if (excludeId) {
    where.push('p.id != ?');
    params.push(excludeId);
  }
  const sql = `SELECT p.* FROM products p ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${SORTS[sort] || SORTS.newest} LIMIT ?`;
  const rows = await db.all(sql, [...params, limit]);
  const { images, variants } = await loadRelations(db, rows.map((r) => r.id));
  return rows.map((r) => shape(r, images.get(r.id), variants.get(r.id), { admin }));
}

async function get(id, { admin = false } = {}) {
  const db = await getDb();
  const row = await db.get('SELECT * FROM products WHERE id = ?', [id]);
  if (!row) return null;
  const { images, variants } = await loadRelations(db, [id]);
  return shape(row, images.get(id), variants.get(id), { admin });
}

async function categories() {
  const db = await getDb();
  const [countRows, rows] = await Promise.all([
    db.all('SELECT category, COUNT(*) AS n FROM products GROUP BY category'),
    db.all(
      `SELECT p.category, i.image_url FROM products p
       JOIN product_images i ON i.product_id = p.id
       WHERE i.id = (SELECT id FROM product_images WHERE product_id = p.id ORDER BY sort_order, id LIMIT 1)
       ORDER BY p.created_at DESC, p.id DESC`
    ),
  ]);
  const counts = new Map(countRows.map((r) => [r.category, r.n]));
  const covers = new Map();
  for (const r of rows) if (!covers.has(r.category)) covers.set(r.category, r.image_url);
  return config.categories.map((name) => ({ name, count: counts.get(name) || 0, image: covers.get(name) || null }));
}

async function writeVariants(db, productId, sizes) {
  for (const { size, stock } of sizes) {
    await db.run(
      `INSERT INTO product_variants (product_id, size, stock_quantity) VALUES (?, ?, ?)
       ON CONFLICT(product_id, size) DO UPDATE SET stock_quantity = excluded.stock_quantity`,
      [productId, size, stock]
    );
  }
  const keep = sizes.map((s) => s.size);
  await db.run(`DELETE FROM product_variants WHERE product_id = ? AND size NOT IN (${placeholders(keep.length)})`, [productId, ...keep]);
}

function create(data, images) {
  return transaction(async (db) => {
    const id = await db.insert(
      `INSERT INTO products (name, description, category, mrp, selling_price, is_featured, is_sold_out)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [data.name, data.description, data.category, data.mrp, data.sellingPrice, data.isFeatured ? 1 : 0, data.isSoldOut ? 1 : 0]
    );
    await writeVariants(db, id, data.sizes);
    for (const [index, img] of images.entries()) {
      await db.run('INSERT INTO product_images (product_id, image_url, public_id, sort_order) VALUES (?, ?, ?, ?)', [id, img.url, img.publicId, index]);
    }
    return id;
  });
}

/** Returns the image rows that were removed so the caller can delete them from storage. */
function update(id, data, { newImages = [], removeImageIds = [] } = {}) {
  return transaction(async (db) => {
    const existing = await db.get('SELECT id FROM products WHERE id = ?', [id]);
    if (!existing) throw new HttpError(404, 'Product not found.');

    const current = await db.all('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order, id', [id]);
    const removing = current.filter((img) => removeImageIds.includes(img.id));
    const remaining = current.length - removing.length + newImages.length;
    if (remaining < 1) throw new HttpError(400, 'A product needs at least one photo.');
    if (remaining > config.upload.maxImagesPerProduct) {
      throw new HttpError(400, `A product can have at most ${config.upload.maxImagesPerProduct} photos.`);
    }

    await db.run(
      `UPDATE products SET name = ?, description = ?, category = ?, mrp = ?, selling_price = ?,
         is_featured = ?, is_sold_out = ?, updated_at = ${db.now} WHERE id = ?`,
      [data.name, data.description, data.category, data.mrp, data.sellingPrice, data.isFeatured ? 1 : 0, data.isSoldOut ? 1 : 0, id]
    );
    await writeVariants(db, id, data.sizes);

    for (const img of removing) await db.run('DELETE FROM product_images WHERE id = ?', [img.id]);
    const { m: maxOrder } = await db.get('SELECT COALESCE(MAX(sort_order), -1) AS m FROM product_images WHERE product_id = ?', [id]);
    for (const [index, img] of newImages.entries()) {
      await db.run('INSERT INTO product_images (product_id, image_url, public_id, sort_order) VALUES (?, ?, ?, ?)', [id, img.url, img.publicId, maxOrder + 1 + index]);
    }
    return removing;
  });
}

function remove(id) {
  return transaction(async (db) => {
    const row = await db.get('SELECT id FROM products WHERE id = ?', [id]);
    if (!row) throw new HttpError(404, 'Product not found.');
    const images = await db.all('SELECT * FROM product_images WHERE product_id = ?', [id]);
    await db.run('DELETE FROM products WHERE id = ?', [id]); // variants/images cascade; order items keep their snapshot
    return images;
  });
}

async function setSoldOut(id, soldOut) {
  const db = await getDb();
  const result = await db.run(`UPDATE products SET is_sold_out = ?, updated_at = ${db.now} WHERE id = ?`, [soldOut ? 1 : 0, id]);
  if (result.changes === 0) throw new HttpError(404, 'Product not found.');
}

function makeCover(productId, imageId) {
  return transaction(async (db) => {
    const img = await db.get('SELECT id FROM product_images WHERE id = ? AND product_id = ?', [imageId, productId]);
    if (!img) throw new HttpError(404, 'Photo not found.');
    const { m: min } = await db.get('SELECT MIN(sort_order) AS m FROM product_images WHERE product_id = ?', [productId]);
    await db.run('UPDATE product_images SET sort_order = ? WHERE id = ?', [min - 1, imageId]);
  });
}

/**
 * Prices cart lines with CURRENT database values (never trust the browser) and reports
 * problems such as sold-out sizes or reduced stock.
 */
async function priceCart(items) {
  const lines = await Promise.all(items.map(async (item) => {
    const product = await get(item.productId);
    const base = { productId: item.productId, size: item.size, quantity: item.quantity };
    if (!product) {
      return { ...base, status: 'removed', message: 'This product is no longer available.', name: 'Unavailable product', image: null, unitPrice: 0, mrp: 0, stock: 0, sizes: [], adjustedQuantity: 0, lineTotal: 0 };
    }
    const variant = product.sizes.find((s) => s.size === item.size);
    const stock = variant && variant.available ? variant.stock : 0;
    const out = {
      ...base,
      name: product.name,
      image: product.images[0] || null,
      unitPrice: product.sellingPrice,
      mrp: product.mrp,
      stock,
      sizes: product.sizes,
      adjustedQuantity: Math.min(item.quantity, stock),
      status: 'ok',
      message: '',
    };
    if (stock === 0) {
      out.status = 'unavailable';
      out.message = product.soldOut ? 'Sold out' : `Size ${item.size} is sold out. Please choose another size.`;
      out.adjustedQuantity = 0;
    } else if (item.quantity > stock) {
      out.status = 'reduced';
      out.message = `Only ${stock} left in size ${item.size}.`;
    }
    out.lineTotal = out.unitPrice * out.adjustedQuantity;
    return out;
  }));
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, subtotal, total: subtotal, canCheckout: lines.length > 0 && lines.every((l) => l.status === 'ok') };
}

module.exports = { list, get, categories, create, update, remove, setSoldOut, makeCover, priceCart };
