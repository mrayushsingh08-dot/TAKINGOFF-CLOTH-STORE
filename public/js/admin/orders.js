(function () {
  'use strict';
  var esc = Admin.esc;
  var STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];
  var list = document.getElementById('orders-list');
  var chips = document.getElementById('status-chips');
  var searchInput = document.getElementById('order-search');
  var state = { status: '', q: '' };
  var openIds = {};
  var reqId = 0;

  function renderChips(counts) {
    var items = [['', 'All', counts.all]].concat(STATUSES.map(function (s) { return [s, s, counts[s] || 0]; }));
    chips.innerHTML = items
      .map(function (c) {
        return '<button type="button" class="chip' + (state.status === c[0] ? ' is-active' : '') + '" data-status="' + c[0] + '">' + c[1] + '<small>' + c[2] + '</small></button>';
      })
      .join('');
  }

  function orderHtml(o) {
    var isOpen = Boolean(openIds[o.id]);
    var options = STATUSES.map(function (s) { return '<option' + (s === o.status ? ' selected' : '') + '>' + s + '</option>'; }).join('');
    var items = o.items
      .map(function (i) {
        return '<div class="item-row"><span>' + esc(i.name) + ' <small class="muted">(size ' + esc(i.size) + ') × ' + i.quantity + '</small></span><span>' + Admin.money(i.lineTotal) + '</span></div>';
      })
      .join('');
    var c = o.customer;
    var body = isOpen
      ? '<div class="order-body"><div><h3>Items</h3>' + items +
        '<div class="item-row" style="border:0"><strong>Total</strong><strong>' + Admin.money(o.total) + '</strong></div></div>' +
        '<div><h3>Customer</h3><p><strong>' + esc(c.fullName) + '</strong><br>' + esc(c.mobile) + '</p>' +
        '<h3 style="margin-top:12px">Delivery address</h3><p>' + esc(c.address) + '<br>' + esc(c.city) + ', ' + esc(c.state) + ' - ' + esc(c.pincode) + '</p>' +
        '<h3 style="margin-top:12px">Payment</h3><p>' + esc(o.paymentLabel) + '</p>' +
        (o.notes ? '<h3 style="margin-top:12px">Customer notes</h3><p>' + esc(o.notes) + '</p>' : '') + '</div></div>'
      : '';
    return (
      '<article class="order-card" data-id="' + o.id + '">' +
      '<div class="order-top">' +
      '<div><strong>' + esc(o.orderNumber) + '</strong><small>' + esc(Admin.date(o.createdAt)) + '</small></div>' +
      '<div><strong>' + esc(c.fullName) + '</strong><small>' + esc(c.mobile) + ' · ' + o.itemCount + (o.itemCount === 1 ? ' item' : ' items') + '</small></div>' +
      '<div><strong>' + Admin.money(o.total) + '</strong><span class="status status-' + esc(o.status) + '">' + esc(o.status) + '</span></div>' +
      '<div class="order-actions">' +
      '<label class="visually-hidden" for="st-' + o.id + '">Order status</label>' +
      '<select id="st-' + o.id + '" data-action="status">' + options + '</select>' +
      (o.whatsappLink ? '<a class="btn btn-outline btn-sm" target="_blank" rel="noopener noreferrer" href="' + esc(o.whatsappLink) + '">WhatsApp</a>' : '') +
      '<button type="button" class="btn btn-outline btn-sm" data-action="toggle" aria-expanded="' + isOpen + '">' + (isOpen ? 'Hide' : 'Details') + '</button>' +
      '</div></div>' + body + '</article>'
    );
  }

  var cache = [];
  function renderList() {
    if (!cache.length) {
      list.innerHTML = '<div class="empty"><h2>No orders found</h2><p>' + (state.status || state.q ? 'Try a different filter.' : 'Orders will show up here when customers check out.') + '</p></div>';
      return;
    }
    list.innerHTML = '<div class="row-list">' + cache.map(orderHtml).join('') + '</div>';
  }

  function load() {
    var id = ++reqId;
    var qs = new URLSearchParams();
    if (state.status) qs.set('status', state.status);
    if (state.q) qs.set('q', state.q);
    return Admin.api('/api/admin/orders?' + qs.toString())
      .then(function (d) {
        if (id !== reqId) return;
        cache = d.orders;
        renderChips(d.counts);
        renderList();
      })
      .catch(function (e) { list.innerHTML = '<p class="muted">' + esc(e.message) + '</p>'; });
  }

  chips.addEventListener('click', function (e) {
    var b = e.target.closest('.chip');
    if (!b) return;
    state.status = b.getAttribute('data-status');
    load();
  });

  var timer;
  searchInput.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(function () { state.q = searchInput.value.trim(); load(); }, 300);
  });
  document.getElementById('order-search-form').addEventListener('submit', function (e) {
    e.preventDefault();
    state.q = searchInput.value.trim();
    load();
  });

  list.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action="toggle"]');
    if (!btn) return;
    var id = Number(btn.closest('.order-card').getAttribute('data-id'));
    openIds[id] = !openIds[id];
    renderList();
  });

  list.addEventListener('change', function (e) {
    var sel = e.target.closest('select[data-action="status"]');
    if (!sel) return;
    var id = Number(sel.closest('.order-card').getAttribute('data-id'));
    var next = sel.value;
    var run = next === 'Cancelled'
      ? Admin.confirm('Cancel this order? The reserved stock will be added back to the products.', 'Yes, cancel order')
      : Promise.resolve(true);
    run.then(function (ok) {
      if (!ok) return load();
      return Admin.api('/api/admin/orders/' + id + '/status', { method: 'PATCH', json: { status: next } })
        .then(function () { Admin.toast('Order marked as ' + next + '.'); return load(); })
        .catch(function (err) { Admin.toast(err.message, 'error'); return load(); });
    });
  });

  Admin.ready.then(load);
})();
