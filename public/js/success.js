(function () {
  'use strict';
  var esc = Shop.esc;
  var root = document.getElementById('success-root');
  var wanted = new URLSearchParams(location.search).get('order');
  var order = null;
  try { order = JSON.parse(sessionStorage.getItem('store_last_order') || 'null'); } catch (e) { order = null; }

  if (!order || (wanted && order.orderNumber !== wanted)) {
    root.innerHTML =
      '<div class="empty"><h1>Order details not available</h1><p>If you just placed an order, it was saved. Please contact the shop with your order ID' + (wanted ? ' <strong>' + esc(wanted) + '</strong>' : '') + '.</p><a class="btn btn-dark" href="/shop">Continue shopping</a></div>';
    return;
  }

  Shop.config().then(function (cfg) {
    var itemsText = order.items.map(function (i) { return '- ' + i.name + ' (' + i.size + ') x ' + i.quantity; }).join('\n');
    var message = 'Hello ' + cfg.shopName + ', I placed order ' + order.orderNumber + ' (total ' + 'Rs. ' + order.total + ').\n' + itemsText + '\nPayment: ' + order.paymentLabel + '.';
    var waLink = cfg.whatsappNumber ? 'https://wa.me/' + cfg.whatsappNumber + '?text=' + encodeURIComponent(message) : '';
    var isUpi = order.paymentMethod === 'WHATSAPP_UPI';

    var steps = isUpi
      ? 'Please send us a WhatsApp message to confirm your order and receive the UPI payment details.' + (cfg.upiId ? ' UPI ID: <strong>' + esc(cfg.upiId) + '</strong>.' : '')
      : 'We will confirm your order shortly. You can pay in cash when it arrives.';

    root.innerHTML =
      '<div class="success-card">' +
      '<div class="success-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></div>' +
      '<h1>Thank you, ' + esc(order.customer.fullName.split(' ')[0]) + '!</h1>' +
      '<p class="muted">Your order has been placed.</p>' +
      '<div class="order-id"><span>Order ID: <span id="order-number">' + esc(order.orderNumber) + '</span></span><button type="button" id="copy-id">Copy</button></div>' +
      '</div>' +
      '<div class="receipt form-card">' +
      '<div class="next-steps">' + steps + '</div>' +
      '<div><h3>Items</h3>' +
      order.items.map(function (i) {
        return '<div class="sum-line" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><strong>' + esc(i.name) + '</strong><small>Size ' + esc(i.size) + ' · Qty ' + i.quantity + ' · ' + Shop.money(i.unitPrice) + ' each</small></div><span>' + Shop.money(i.lineTotal) + '</span></div>';
      }).join('') + '</div>' +
      '<dl class="totals"><div class="grand"><dt>Total</dt><dd>' + Shop.money(order.total) + '</dd></div><div><dt>Payment</dt><dd>' + esc(order.paymentLabel) + '</dd></div></dl>' +
      '<div><h3>Delivering to</h3><p>' + esc(order.customer.fullName) + '<br>' + esc(order.customer.address) + '<br>' + esc(order.customer.city) + ', ' + esc(order.customer.state) + ' - ' + esc(order.customer.pincode) + '<br>Mobile: ' + esc(order.customer.mobile) + '</p></div>' +
      (order.notes ? '<div><h3>Your notes</h3><p>' + esc(order.notes) + '</p></div>' : '') +
      '</div>' +
      '<div class="success-actions">' +
      (waLink ? '<a class="btn btn-dark" href="' + esc(waLink) + '" target="_blank" rel="noopener noreferrer">Confirm on WhatsApp</a>' : '') +
      '<a class="btn btn-outline" href="/shop">Continue shopping</a></div>';

    document.getElementById('copy-id').addEventListener('click', function () {
      var btn = this;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(order.orderNumber).then(function () {
          btn.textContent = 'Copied';
        }, function () {});
      }
    });
  });
})();
