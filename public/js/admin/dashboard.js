(function () {
  'use strict';
  var esc = Admin.esc;

  Admin.ready
    .then(function () { return Admin.api('/api/admin/dashboard'); })
    .then(function (d) {
      var stats = [
        [d.totalProducts, 'Total products', ''],
        [d.totalOrders, 'Total orders', ''],
        [d.pendingOrders, 'Pending orders', d.pendingOrders ? ' is-alert' : ''],
        [d.soldOutProducts, 'Sold out products', ''],
      ];
      document.getElementById('stats').innerHTML = stats
        .map(function (s) { return '<div class="stat' + s[2] + '"><span class="stat-num">' + s[0] + '</span><span class="stat-label">' + s[1] + '</span></div>'; })
        .join('');

      var box = document.getElementById('recent-orders');
      if (!d.recentOrders.length) {
        box.innerHTML = '<p class="muted">No orders yet. They will appear here as soon as a customer checks out.</p>';
        return;
      }
      box.innerHTML = d.recentOrders
        .map(function (o) {
          return (
            '<div class="mini-order"><div><strong>' + esc(o.orderNumber) + '</strong> · ' + esc(o.customer.fullName) +
            '<br><small>' + esc(Admin.date(o.createdAt)) + ' · ' + o.itemCount + (o.itemCount === 1 ? ' item' : ' items') + '</small></div>' +
            '<div style="text-align:right"><strong>' + Admin.money(o.total) + '</strong><br><span class="status status-' + esc(o.status) + '">' + esc(o.status) + '</span></div></div>'
          );
        })
        .join('');
    })
    .catch(function (e) { Admin.toast(e.message, 'error'); });
})();
