(function () {
  'use strict';
  var esc = Shop.esc;
  var root = document.getElementById('cart-root');
  var data = null;
  var notices = [];

  function renderEmpty() {
    root.innerHTML =
      '<div class="empty"><h2>Your cart is empty</h2><p>Add something you like and it will show up here.</p><a class="btn btn-dark" href="/shop">Continue shopping</a></div>';
  }

  function lineHtml(l) {
    var bad = l.status === 'unavailable' || l.status === 'removed';
    var sizeOptions = l.sizes
      .map(function (s) {
        var label = s.size + (s.available ? '' : ' (sold out)');
        return '<option value="' + esc(s.size) + '"' + (s.size === l.size ? ' selected' : '') + (s.available || s.size === l.size ? '' : ' disabled') + '>' + esc(label) + '</option>';
      })
      .join('');
    var qtyQ = l.status === 'reduced' ? l.adjustedQuantity : l.quantity;
    var controls = l.status === 'removed'
      ? ''
      : '<div class="cart-controls">' +
        '<label class="visually-hidden" for="size-' + l.productId + '-' + esc(l.size) + '">Size</label>' +
        '<select class="size-select" id="size-' + l.productId + '-' + esc(l.size) + '" data-action="size">' + sizeOptions + '</select>' +
        '<div class="qty"><button type="button" data-action="minus" aria-label="Decrease quantity"' + (bad || qtyQ <= 1 ? ' disabled' : '') + '>−</button>' +
        '<output>' + (bad ? 0 : qtyQ) + '</output>' +
        '<button type="button" data-action="plus" aria-label="Increase quantity"' + (bad || qtyQ >= Math.min(l.stock, 20) ? ' disabled' : '') + '>+</button></div></div>';
    var msg = l.message ? '<p class="line-msg' + (l.status === 'reduced' ? ' warn' : '') + '">' + esc(l.message) + '</p>' : '';
    var price = l.status === 'removed' ? '' :
      '<div class="price"><span class="price-now">' + Shop.money(l.unitPrice) + '</span>' + (l.mrp > l.unitPrice ? '<s class="price-mrp">' + Shop.money(l.mrp) + '</s>' : '') + '</div>';
    return (
      '<article class="cart-line' + (bad ? ' is-bad' : '') + '" data-id="' + l.productId + '" data-size="' + esc(l.size) + '">' +
      '<a class="cart-thumb" href="/product?id=' + l.productId + '" tabindex="-1" aria-hidden="true"><img src="' + esc(Shop.img(l.image, 300)) + '" alt="" width="110" height="147"></a>' +
      '<div class="cart-info">' +
      '<a class="cart-name" href="/product?id=' + l.productId + '">' + esc(l.name) + '</a>' + price + controls + msg + '</div>' +
      '<div class="line-side"><span class="line-total">' + (bad ? '' : Shop.money(l.lineTotal)) + '</span>' +
      '<button type="button" class="link-btn" data-action="remove" aria-label="Remove ' + esc(l.name) + ' from cart">Remove</button></div>' +
      '</article>'
    );
  }

  function render() {
    var noticeHtml = notices.map(function (n) { return '<div class="notice">' + esc(n) + '</div>'; }).join('');
    var blocked = !data.canCheckout;
    root.innerHTML =
      noticeHtml +
      '<div class="cart-layout">' +
      '<div><div class="cart-lines">' + data.lines.map(lineHtml).join('') + '</div>' +
      '<p style="margin-top:18px"><a class="link-arrow" href="/shop">&larr; Continue shopping</a></p></div>' +
      '<aside class="summary-card sticky" aria-label="Cart summary"><h2>Summary</h2>' +
      '<dl class="totals"><div><dt>Subtotal</dt><dd>' + Shop.money(data.subtotal) + '</dd></div>' +
      '<div><dt>Delivery</dt><dd>Confirmed by shop</dd></div>' +
      '<div class="grand"><dt>Total</dt><dd>' + Shop.money(data.total) + '</dd></div></dl>' +
      (blocked ? '<p class="notice error" role="alert">Please fix or remove the highlighted items to continue.</p>' : '') +
      '<a class="btn btn-dark btn-block btn-lg' + (blocked ? ' is-disabled' : '') + '" href="/checkout"' + (blocked ? ' aria-disabled="true" tabindex="-1"' : '') + '>Proceed to checkout</a>' +
      '<p class="muted" style="font-size:.85rem">Cash on Delivery available. No account needed.</p></aside></div>';
  }

  /* Ask the server for fresh prices/stock, then tidy the local cart to match. */
  function refresh() {
    var items = Shop.cart.read();
    if (!items.length) return renderEmpty();
    Shop.api('/api/cart/validate', { method: 'POST', json: { items: items } })
      .then(function (res) {
        var cleaned = Shop.cart.read();
        var changed = false;
        res.lines.forEach(function (l) {
          if (l.status === 'removed') {
            notices.push('"' + l.name + '" is no longer available and was removed from your cart.');
            cleaned = cleaned.filter(function (i) { return !(i.productId === l.productId && i.size === l.size); });
            changed = true;
          } else if (l.status === 'reduced') {
            notices.push('Only ' + l.adjustedQuantity + ' left of ' + l.name + ' in size ' + l.size + '. We updated your quantity.');
            cleaned.forEach(function (i) { if (i.productId === l.productId && i.size === l.size) i.quantity = l.adjustedQuantity; });
            changed = true;
          }
        });
        if (changed) {
          Shop.cart.replace(cleaned);
          return refreshAfterFix();
        }
        data = res;
        render();
      })
      .catch(function (err) {
        root.innerHTML = '<div class="empty"><h2>Could not load your cart</h2><p>' + esc(err.message) + '</p><button class="btn btn-dark" type="button" id="retry">Try again</button></div>';
        document.getElementById('retry').addEventListener('click', refresh);
      });
  }
  function refreshAfterFix() {
    var items = Shop.cart.read();
    if (!items.length) return renderEmpty();
    return Shop.api('/api/cart/validate', { method: 'POST', json: { items: items } }).then(function (res) { data = res; render(); });
  }

  root.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn || btn.tagName === 'SELECT') return;
    var line = btn.closest('.cart-line');
    if (!line) return;
    var id = Number(line.getAttribute('data-id'));
    var size = line.getAttribute('data-size');
    var action = btn.getAttribute('data-action');
    var current = Shop.cart.read().filter(function (i) { return i.productId === id && i.size === size; })[0];
    if (!current) return;
    notices = [];
    if (action === 'remove') Shop.cart.remove(id, size);
    else if (action === 'minus') Shop.cart.setQuantity(id, size, current.quantity - 1);
    else if (action === 'plus') Shop.cart.setQuantity(id, size, current.quantity + 1);
    refresh();
  });

  root.addEventListener('change', function (e) {
    var select = e.target.closest('select[data-action="size"]');
    if (!select) return;
    var line = select.closest('.cart-line');
    var id = Number(line.getAttribute('data-id'));
    var oldSize = line.getAttribute('data-size');
    var info = data.lines.filter(function (l) { return l.productId === id && l.size === oldSize; })[0];
    var target = info && info.sizes.filter(function (s) { return s.size === select.value; })[0];
    notices = [];
    Shop.cart.changeSize(id, oldSize, select.value, target ? target.stock : 20);
    refresh();
  });

  document.addEventListener('cart:external', function () { notices = []; refresh(); });
  refresh();
})();
