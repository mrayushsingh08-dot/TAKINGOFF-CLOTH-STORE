'use strict';
const crypto = require('crypto');
const config = require('../config');
const { getDb, transaction, iso } = require('../database/connection');
const { HttpError } = require('../lib/http');
const { toWhatsAppNumber } = require('./phone');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid confusion on the phone

class OrderError extends HttpError {
  constructor(problems) {
    super(409, 'Some items in your cart are no longer available in the quantity you chose.', { items: problems });
  }
}

function randomCode(length) {
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

async function newOrderNumber(db) {
  const d = new Date();
  const stamp = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  for (let i = 0; i < 20; i += 1) {
    const candidate = `ORD-${stamp}-${randomCode(5)}`;
    if (!(await db.get('SELECT 1 FROM orders WHERE order_number = ?', [candidate]))) return candidate;
  }
  throw new Error('Could not generate a unique order number');
}

/**
 * Places an order. Prices and totals come from the database, never from the browser.
 * Everything happens in ONE transaction: if any item is short on stock nothing is saved.
 */
function place({ customer, items, paymentMethod, notes }) {
  return transaction(async (db) => {
    const problems = [];
    const lines = [];

    for (const item of items) {
      const row = await db.get(
        `SELECT p.id, p.name, p.selling_price, p.is_sold_out, v.id AS variant_id, v.stock_quantity
         FROM products p LEFT JOIN product_variants v ON v.product_id = p.id AND v.size = ?
         WHERE p.id = ?`,
        [item.size, item.productId]
      );
      const base = { productId: item.productId, size: item.size };
      if (!row) {
        problems.push({ ...base, name: 'Unknown product', available: 0, message: 'This product is no longer available.' });
      } else if (row.is_sold_out || !row.variant_id || row.stock_quantity <= 0) {
        problems.push({ ...base, name: row.name, available: 0, message: `${row.name} (size ${item.size}) is sold out.` });
      } else if (row.stock_quantity < item.quantity) {
        problems.push({ ...base, name: row.name, available: row.stock_quantity, message: `Only ${row.stock_quantity} left of ${row.name} in size ${item.size}.` });
      } else {
        lines.push({ ...item, variantId: row.variant_id, name: row.name, unitPrice: row.selling_price });
      }
    }
    if (problems.length) throw new OrderError(problems);

    // Atomic guard: the UPDATE only succeeds while enough stock remains.
    for (const line of lines) {
      const result = await db.run('UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE id = ? AND stock_quantity >= ?', [
        line.quantity,
        line.variantId,
        line.quantity,
      ]);
      if (result.changes !== 1) {
        throw new OrderError([{ productId: line.productId, size: line.size, name: line.name, available: 0, message: `${line.name} (size ${line.size}) was just sold out.` }]);
      }
    }

    const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
    const customerId = await db.insert('INSERT INTO customers (full_name, mobile, address, city, state, pincode) VALUES (?, ?, ?, ?, ?, ?)', [
      customer.fullName,
      customer.mobile,
      customer.address,
      customer.city,
      customer.state,
      customer.pincode,
    ]);
    const orderNumber = await newOrderNumber(db);
    const orderId = await db.insert(
      'INSERT INTO orders (order_number, customer_id, subtotal, total_amount, payment_method, notes) VALUES (?, ?, ?, ?, ?, ?)',
      [orderNumber, customerId, subtotal, subtotal, paymentMethod, notes]
    );
    for (const l of lines) {
      await db.run('INSERT INTO order_items (order_id, product_id, product_name, selected_size, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?)', [
        orderId,
        l.productId,
        l.name,
        l.size,
        l.quantity,
        l.unitPrice,
      ]);
    }

    return orderId;
  });
}

async function hydrate(db, rows) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const itemRows = await db.all(`SELECT * FROM order_items WHERE order_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`, ids);
  const byOrder = new Map();
  for (const it of itemRows) {
    if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
    byOrder.get(it.order_id).push(it);
  }
  return rows.map((r) => {
    const items = (byOrder.get(r.id) || []).map((it) => ({
      productId: it.product_id,
      name: it.product_name,
      size: it.selected_size,
      quantity: it.quantity,
      unitPrice: it.unit_price,
      lineTotal: it.unit_price * it.quantity,
    }));
    const order = {
      id: r.id,
      orderNumber: r.order_number,
      status: r.order_status,
      paymentMethod: r.payment_method,
      paymentLabel: config.paymentMethods[r.payment_method] || r.payment_method,
      subtotal: r.subtotal,
      total: r.total_amount,
      notes: r.notes,
      createdAt: iso(r.created_at),
      updatedAt: iso(r.updated_at),
      customer: { fullName: r.full_name, mobile: r.mobile, address: r.address, city: r.city, state: r.state, pincode: r.pincode },
      items,
      itemCount: items.reduce((s, i) => s + i.quantity, 0),
    };
    const number = toWhatsAppNumber(r.mobile, config.shop.countryCode);
    const text = `Hello ${r.full_name}, this is ${config.shop.name} regarding your order ${r.order_number} (total Rs. ${r.total_amount}). Current status: ${r.order_status}.`;
    order.whatsappLink = number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
    return order;
  });
}

const ORDER_SELECT = `SELECT o.*, c.full_name, c.mobile, c.address, c.city, c.state, c.pincode
  FROM orders o JOIN customers c ON c.id = o.customer_id`;

async function getById(id) {
  const db = await getDb();
  const row = await db.get(`${ORDER_SELECT} WHERE o.id = ?`, [id]);
  return row ? (await hydrate(db, [row]))[0] : null;
}

async function listForAdmin({ status = '', search = '', limit = 100, offset = 0 } = {}) {
  const db = await getDb();
  const where = [];
  const params = [];
  if (status && config.orderStatuses.includes(status)) {
    where.push('o.order_status = ?');
    params.push(status);
  }
  if (search) {
    const like = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(`(o.order_number ${db.like} ? ESCAPE '\\' OR c.full_name ${db.like} ? ESCAPE '\\' OR c.mobile ${db.like} ? ESCAPE '\\')`);
    params.push(like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [totalRow, rows, statusRows] = await Promise.all([
    db.get(`SELECT COUNT(*) AS n FROM orders o JOIN customers c ON c.id = o.customer_id ${clause}`, params),
    db.all(`${ORDER_SELECT} ${clause} ORDER BY o.created_at DESC, o.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]),
    db.all('SELECT order_status, COUNT(*) AS n FROM orders GROUP BY order_status'),
  ]);
  const counts = { all: 0 };
  for (const s of config.orderStatuses) counts[s] = 0;
  for (const r of statusRows) {
    counts[r.order_status] = r.n;
    counts.all += r.n;
  }
  return { orders: await hydrate(db, rows), total: totalRow.n, counts };
}

/**
 * Changes the order status. Cancelling puts the stock back; re-opening a cancelled order
 * takes it out again (and fails if the stock has since been sold).
 */
function updateStatus(id, status) {
  return transaction(async (db) => {
    const order = await db.get('SELECT id, order_status FROM orders WHERE id = ?', [id]);
    if (!order) throw new HttpError(404, 'Order not found.');
    const wasCancelled = order.order_status === 'Cancelled';
    const willCancel = status === 'Cancelled';
    const items = await db.all('SELECT * FROM order_items WHERE order_id = ?', [id]);

    if (!wasCancelled && willCancel) {
      for (const it of items) {
        if (it.product_id) {
          await db.run('UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE product_id = ? AND size = ?', [it.quantity, it.product_id, it.selected_size]);
        }
      }
    } else if (wasCancelled && !willCancel) {
      for (const it of items) {
        if (!it.product_id) continue;
        const r = await db.run(
          'UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE product_id = ? AND size = ? AND stock_quantity >= ?',
          [it.quantity, it.product_id, it.selected_size, it.quantity]
        );
        if (r.changes !== 1) {
          throw new HttpError(409, `Cannot re-open this order: not enough stock left for ${it.product_name} (size ${it.selected_size}).`);
        }
      }
    }
    await db.run(`UPDATE orders SET order_status = ?, updated_at = ${db.now} WHERE id = ?`, [status, id]);
  });
}

async function dashboard() {
  const db = await getDb();
  const one = async (sql) => (await db.get(sql)).n;
  const [totalProducts, totalOrders, pendingOrders, soldOutProducts, recent] = await Promise.all([
    one('SELECT COUNT(*) AS n FROM products'),
    one('SELECT COUNT(*) AS n FROM orders'),
    one("SELECT COUNT(*) AS n FROM orders WHERE order_status = 'Pending'"),
    one(
      `SELECT COUNT(*) AS n FROM products p WHERE p.is_sold_out = 1
         OR NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.stock_quantity > 0)`
    ),
    db.all(`${ORDER_SELECT} ORDER BY o.created_at DESC, o.id DESC LIMIT 6`),
  ]);
  return { totalProducts, totalOrders, pendingOrders, soldOutProducts, recentOrders: await hydrate(db, recent) };
}

module.exports = { place, getById, listForAdmin, updateStatus, dashboard, OrderError };
