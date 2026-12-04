'use strict';
const { getDb } = require('./connection');
const products = require('../services/productService');
const samples = require('./sampleData');

/** Adds demo products (only when the shop has no products yet). Returns how many were added. */
async function seedSamples() {
  const db = await getDb();
  const { n: existing } = await db.get('SELECT COUNT(*) AS n FROM products');
  if (existing > 0) return 0;

  for (const s of samples) {
    const images = [{ url: `/img/sample/${s.slug}-1.svg`, publicId: null }, { url: `/img/sample/${s.slug}-2.svg`, publicId: null }];
    if (s.extraImage) images.push({ url: `/img/sample/${s.slug}-3.svg`, publicId: null });
    const id = await products.create(
      {
        name: s.name,
        description: s.description,
        category: s.category,
        mrp: s.mrp,
        sellingPrice: s.price,
        isFeatured: s.featured,
        isSoldOut: false,
        sizes: Object.entries(s.stock).map(([size, stock]) => ({ size, stock })),
      },
      images
    );
    const created = db.ts(new Date(Date.now() - s.daysAgo * 86400000));
    await db.run('UPDATE products SET created_at = ?, updated_at = ? WHERE id = ?', [created, created, id]);
  }
  return samples.length;
}

/** Removes only the demo products (those whose photos live under /img/sample/). */
async function clearSamples() {
  const db = await getDb();
  const rows = await db.all("SELECT DISTINCT product_id FROM product_images WHERE image_url LIKE '/img/sample/%'");
  for (const { product_id } of rows) await db.run('DELETE FROM products WHERE id = ?', [product_id]);
  return rows.length;
}

module.exports = { seedSamples, clearSamples };
