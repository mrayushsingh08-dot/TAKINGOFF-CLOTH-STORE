(function () {
  'use strict';
  var esc = Shop.esc;
  var root = document.getElementById('product-root');
  var id = parseInt(new URLSearchParams(location.search).get('id'), 10);
  var MAX_QTY = 10;

  var product = null;
  var selectedSize = null;
  var qty = 1;

  function notFound(message) {
    root.innerHTML =
      '<div class="empty" style="grid-column:1/-1"><h1>Product not found</h1><p>' + esc(message || 'This product is no longer available.') + '</p><a class="btn btn-dark" href="/shop">Browse the shop</a></div>';
  }

  function stockFor(size) {
    var s = product.sizes.filter(function (x) { return x.size === size; })[0];
    return s && s.available ? s.stock : 0;
  }

  function render() {
    var p = product;
    var shopName = (document.querySelector('.logo-text') || {}).textContent || '';
    document.title = p.name + ' | ' + shopName;

    var thumbs = p.images.length > 1
      ? '<div class="gallery-thumbs" role="tablist" aria-label="Product photos">' +
        p.images.map(function (src, i) {
          return '<button type="button" class="thumb' + (i === 0 ? ' is-active' : '') + '" data-index="' + i + '" aria-label="Photo ' + (i + 1) + '"><img src="' + esc(Shop.img(src, 200)) + '" alt="" width="68" height="91"></button>';
        }).join('') + '</div>'
      : '';

    var sizeButtons = p.sizes.map(function (s) {
      return '<button type="button" class="size-btn" data-size="' + esc(s.size) + '" aria-pressed="false"' +
        (s.available ? '' : ' disabled title="Sold out"') + '>' + esc(s.size) + '</button>';
    }).join('');

    var price = '<span class="price-now">' + Shop.money(p.sellingPrice) + '</span>' +
      (p.mrp > p.sellingPrice ? '<s class="price-mrp">MRP ' + Shop.money(p.mrp) + '</s><span class="price-off">' + p.discountPercent + '% off</span>' : '');

    var buy = p.soldOut
      ? '<p class="soldout-note">This product is currently sold out.</p>'
      : '<div><div class="opt-label"><span>Size</span></div>' +
        '<div class="size-picker" id="size-picker" role="group" aria-label="Choose a size">' + sizeButtons + '</div>' +
        '<p class="hint" id="size-hint" aria-live="polite"></p></div>' +
        '<div><div class="opt-label"><span>Quantity</span></div>' +
        '<div class="qty"><button type="button" id="qty-minus" aria-label="Decrease quantity">−</button><output id="qty-out" aria-live="polite">1</output><button type="button" id="qty-plus" aria-label="Increase quantity">+</button></div></div>' +
        '<div class="buy-row"><button class="btn btn-dark btn-lg" type="button" id="add-btn">Add to cart</button></div>';

    root.innerHTML =
      '<div class="gallery">' +
      '<div class="gallery-main"><img id="main-img" src="' + esc(Shop.img(p.images[0], 1000)) + '" alt="' + esc(p.name) + '" width="900" height="1200"></div>' + thumbs + '</div>' +
      '<div class="info">' +
      '<p class="card-cat">' + esc(p.category) + '</p>' +
      '<h1>' + esc(p.name) + '</h1>' +
      '<div class="price">' + price + '</div>' +
      (p.description ? '<p class="desc">' + esc(p.description) + '</p>' : '') +
      buy +
      '<ul class="meta-list"><li>Cash on Delivery available</li><li>Order confirmation on WhatsApp</li></ul>' +
      '</div>';

    bind();
  }

  function bind() {
    root.querySelectorAll('.thumb').forEach(function (t) {
      t.addEventListener('click', function () {
        var i = Number(t.getAttribute('data-index'));
        document.getElementById('main-img').src = Shop.img(product.images[i], 1000);
        root.querySelectorAll('.thumb').forEach(function (x) { x.classList.toggle('is-active', x === t); });
      });
    });

    var picker = document.getElementById('size-picker');
    if (!picker) return; // sold out
    var hint = document.getElementById('size-hint');
    var out = document.getElementById('qty-out');
    var minus = document.getElementById('qty-minus');
    var plus = document.getElementById('qty-plus');
    var addBtn = document.getElementById('add-btn');

    function maxQty() { return selectedSize ? Math.min(stockFor(selectedSize), MAX_QTY) : MAX_QTY; }
    function paintQty() {
      qty = Math.max(1, Math.min(qty, maxQty() || 1));
      out.textContent = String(qty);
      minus.disabled = qty <= 1;
      plus.disabled = qty >= maxQty();
    }

    picker.addEventListener('click', function (e) {
      var btn = e.target.closest('.size-btn');
      if (!btn || btn.disabled) return;
      selectedSize = btn.getAttribute('data-size');
      picker.classList.remove('has-error');
      picker.querySelectorAll('.size-btn').forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-selected', on);
        b.setAttribute('aria-pressed', String(on));
      });
      var stock = stockFor(selectedSize);
      hint.className = 'hint' + (stock <= 3 ? ' warn' : '');
      hint.textContent = stock <= 3 ? 'Only ' + stock + ' left in size ' + selectedSize : 'In stock';
      paintQty();
    });
    minus.addEventListener('click', function () { qty -= 1; paintQty(); });
    plus.addEventListener('click', function () { qty += 1; paintQty(); });

    addBtn.addEventListener('click', function () {
      if (!selectedSize) {
        picker.classList.add('has-error');
        hint.className = 'hint error';
        hint.textContent = 'Please select a size first.';
        picker.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      var stock = stockFor(selectedSize);
      if (stock < 1) return;
      var result = Shop.cart.add(product.id, selectedSize, qty, stock);
      if (result.added === 0) {
        Shop.toast('You already have the maximum available (' + stock + ') in your cart.', { type: 'error', href: '/cart', linkText: 'View cart' });
        return;
      }
      Shop.toast(result.capped ? 'Added ' + result.added + ' (only ' + stock + ' available).' : 'Added to your cart.', { href: '/cart', linkText: 'View cart' });
      addBtn.textContent = 'Added ✓';
      setTimeout(function () { addBtn.textContent = 'Add to cart'; }, 1600);
    });
    paintQty();
  }

  function loadRelated(p) {
    Shop.api('/api/products?category=' + encodeURIComponent(p.category) + '&exclude=' + p.id + '&limit=4')
      .then(function (d) {
        var list = d.products;
        if (list.length < 4) {
          return Shop.api('/api/products?limit=8&exclude=' + p.id).then(function (more) {
            var seen = {};
            list.forEach(function (x) { seen[x.id] = true; });
            more.products.forEach(function (x) { if (list.length < 4 && !seen[x.id]) list.push(x); });
            return list;
          });
        }
        return list;
      })
      .then(function (list) {
        if (!list.length) return;
        document.getElementById('related-grid').innerHTML = list.map(Shop.productCard).join('');
        document.getElementById('related-section').hidden = false;
      })
      .catch(function () {});
  }

  if (!(id > 0)) {
    notFound();
  } else {
    Shop.api('/api/products/' + id)
      .then(function (d) {
        product = d.product;
        render();
        loadRelated(product);
      })
      .catch(function (err) { notFound(err.status === 404 ? '' : err.message); });
  }
})();
