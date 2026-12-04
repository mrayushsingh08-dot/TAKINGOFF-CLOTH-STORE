'use strict';
const Router = require('../lib/router');
const { requireAdmin, requireCsrf } = require('../middleware/auth');
const catalog = require('../controllers/catalogController');
const orderCtl = require('../controllers/orderController');
const auth = require('../controllers/authController');
const adminProducts = require('../controllers/adminProductController');
const adminOrders = require('../controllers/adminOrderController');
const { json } = require('../lib/http');

const api = new Router();

// ---------- Public ----------
api.get('/api/health', (ctx) => json(ctx.res, 200, { ok: true }));
api.get('/api/config', catalog.getConfig);
api.get('/api/products', catalog.listProducts);
api.get('/api/products/:id', catalog.getProduct);
api.get('/api/categories', catalog.listCategories);
api.post('/api/cart/validate', catalog.validateCart);
api.post('/api/orders', orderCtl.createOrder);

// ---------- Admin ----------
const read = [requireAdmin];
const write = [requireAdmin, requireCsrf];

api.post('/api/admin/login', auth.login);
api.post('/api/admin/logout', ...write, auth.logout);
api.get('/api/admin/me', ...read, auth.me);
api.post('/api/admin/change-password', ...write, auth.changePassword);

api.get('/api/admin/dashboard', ...read, adminOrders.dashboard);
api.get('/api/admin/backup', ...read, adminOrders.backup);

api.get('/api/admin/products', ...read, adminProducts.list);
api.post('/api/admin/products', ...write, adminProducts.create);
api.get('/api/admin/products/:id', ...read, adminProducts.get);
api.put('/api/admin/products/:id', ...write, adminProducts.update);
api.delete('/api/admin/products/:id', ...write, adminProducts.remove);
api.patch('/api/admin/products/:id/sold-out', ...write, adminProducts.setSoldOut);
api.post('/api/admin/products/:id/images/:imageId/cover', ...write, adminProducts.makeCover);

api.get('/api/admin/orders', ...read, adminOrders.list);
api.patch('/api/admin/orders/:id/status', ...write, adminOrders.updateStatus);

module.exports = api;
