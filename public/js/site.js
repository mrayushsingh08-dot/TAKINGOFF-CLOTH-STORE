/* Shared storefront code: helpers, cart (localStorage), header behaviour. */
(function () {
  'use strict';

  var CART_KEY = 'store_cart_v1';
  var Shop = (window.Shop = {});

  /* ---------- helpers ---------- */
  Shop.esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  Shop.money = function (n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN');
  };
  Shop.date = function (iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  };
  Shop.debounce = function (fn, wait) {
    var t;
    return function () {
      var args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(null, args); }, wait);
    };
  };
  /* Cloudinary images: ask for a right-sized, optimised version. */
  Shop.img = function (url, width) {
    if (!url) return '/img/placeholder.svg';
    var m = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.*)$/.exec(url);
    if (m && !/^(?:[a-z]{1,3}_[^/]+,?)+\//.test(m[2])) return m[1] + 'f_auto,q_auto,w_' + (width || 800) + '/' + m[2];
    return url;
  };

  Shop.api = function (url, options) {
    options = options || {};
    var init = { method: options.method || 'GET', headers: { Accept: 'application/json' } };
    if (options.json !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.json);
    }
    return fetch(url, init).then(
      function (res) {
        return res.json().catch(function () { return null; }).then(function (data) {
          if (!res.ok) {
            var err = new Error((data && data.error) || 'Something went wrong. Please try again.');
            err.status = res.status;
            err.details = data && data.details;
            throw err;
          }
          return data;
        });
      },
      function () {
        var err = new Error('Network problem. Please check your internet connection and try again.');
        err.network = true;
        throw err;
      }
    );
  };

  var configPromise = null;
  Shop.config = function () {
    if (!configPromise) configPromise = Shop.api('/api/config');
    return configPromise;
  };

  Shop.toast = function (message, opts) {
    opts = opts || {};
    var box = document.getElementById('toasts');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast' + (opts.type === 'error' ? ' error' : '');
    el.setAttribute('role', opts.type === 'error' ? 'alert' : 'status');
    var span = document.createElement('span');
    span.textContent = message;
    el.appendChild(span);
    if (opts.href) {
      var a = document.createElement('a');
      a.href = opts.href;
      a.textContent = opts.linkText || 'View';
      el.appendChild(a);
    }
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, opts.duration || 3800);
  };

  /* ---------- cart (kept in localStorage so it survives refreshes) ---------- */
  var memoryCart = null; // fallback when localStorage is blocked (private mode)

  function validItem(i) {
    return i && Number.isInteger(i.productId) && i.productId > 0 && typeof i.size === 'string' && Number.isInteger(i.quantity) && i.quantity > 0;
  }
  function readCart() {
    if (memoryCart) return memoryCart.slice();
    try {
      var raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(validItem) : [];
    } catch (e) {
      return [];
    }
  }
  function writeCart(items) {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(items));
      memoryCart = null;
    } catch (e) {
      memoryCart = items.slice();
    }
    updateBadge();
    document.dispatchEvent(new CustomEvent('cart:change'));
  }
  function findIndex(items, productId, size) {
    for (var i = 0; i < items.length; i++) if (items[i].productId === productId && items[i].size === size) return i;
    return -1;
  }
  function count() {
    return readCart().reduce(function (sum, i) { return sum + i.quantity; }, 0);
  }
  function updateBadge() {
    var n = count();
    document.querySelectorAll('[data-cart-count]').forEach(function (el) {
      el.textContent = n > 99 ? '99+' : String(n);
      el.hidden = n === 0;
    });
  }

  Shop.cart = {
    read: readCart,
    count: count,
    /* Adds quantity, never above maxStock. Returns { added, capped }. */
    add: function (productId, size, quantity, maxStock) {
      var items = readCart();
      var idx = findIndex(items, productId, size);
      var current = idx >= 0 ? items[idx].quantity : 0;
      var target = Math.min(current + quantity, maxStock || 20);
      var added = target - current;
      if (added > 0) {
        if (idx >= 0) items[idx].quantity = target;
        else items.push({ productId: productId, size: size, quantity: target });
        writeCart(items);
      }
      return { added: added, capped: current + quantity > target };
    },
    setQuantity: function (productId, size, quantity) {
      var items = readCart();
      var idx = findIndex(items, productId, size);
      if (idx < 0) return;
      if (quantity < 1) items.splice(idx, 1);
      else items[idx].quantity = quantity;
      writeCart(items);
    },
    /* Changes the size of a line; merges with an existing line of the same size. */
    changeSize: function (productId, oldSize, newSize, maxStock) {
      var items = readCart();
      var from = findIndex(items, productId, oldSize);
      if (from < 0 || oldSize === newSize) return;
      var qty = items[from].quantity;
      items.splice(from, 1);
      var to = findIndex(items, productId, newSize);
      if (to >= 0) items[to].quantity = Math.min(items[to].quantity + qty, maxStock || 20);
      else items.push({ productId: productId, size: newSize, quantity: Math.min(qty, maxStock || 20) });
      writeCart(items);
    },
    remove: function (productId, size) {
      writeCart(readCart().filter(function (i) { return !(i.productId === productId && i.size === size); }));
    },
    clear: function () { writeCart([]); },
    replace: function (items) { writeCart(items.filter(validItem)); },
  };

  /* ---------- product card (used on home, shop, related) ---------- */
  Shop.productCard = function (p) {
    var url = '/product?id=' + p.id;
    var sizes = p.sizes
      .map(function (s) { return '<span class="size-chip' + (s.available ? '' : ' is-off') + '">' + Shop.esc(s.size) + '</span>'; })
      .join('');
    var badge = p.soldOut ? '<span class="badge badge-soldout">Sold out</span>' : p.isNew ? '<span class="badge badge-new">New</span>' : '';
    var mrp = p.mrp > p.sellingPrice
      ? '<s class="price-mrp">' + Shop.money(p.mrp) + '</s><span class="price-off">' + p.discountPercent + '% off</span>'
      : '';
    return (
      '<article class="card' + (p.soldOut ? ' is-soldout' : '') + '">' +
      '<a class="card-media" href="' + url + '" tabindex="-1" aria-hidden="true">' +
      '<img src="' + Shop.esc(Shop.img(p.images[0], 600)) + '" alt="" loading="lazy" width="600" height="800">' + badge + '</a>' +
      '<div class="card-body">' +
      '<p class="card-cat">' + Shop.esc(p.category) + '</p>' +
      '<h3 class="card-title"><a href="' + url + '">' + Shop.esc(p.name) + '</a></h3>' +
      '<div class="price"><span class="price-now">' + Shop.money(p.sellingPrice) + '</span>' + mrp + '</div>' +
      '<div class="size-row" aria-label="Sizes">' + sizes + '</div>' +
      '<a class="btn btn-outline btn-block" href="' + url + '">View Product</a>' +
      '</div></article>'
    );
  };

  /* ---------- header behaviour ---------- */
  function initHeader() {
    var header = document.getElementById('site-header');
    if (!header) return;
    var menuBtn = header.querySelector('.menu-toggle');
    var searchBtn = header.querySelector('.search-toggle');

    menuBtn.addEventListener('click', function () {
      var open = header.classList.toggle('nav-open');
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    searchBtn.addEventListener('click', function () {
      var open = header.classList.toggle('search-open');
      searchBtn.setAttribute('aria-expanded', String(open));
      if (open) header.querySelector('.header-search input').focus();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        header.classList.remove('nav-open', 'search-open');
        menuBtn.setAttribute('aria-expanded', 'false');
        searchBtn.setAttribute('aria-expanded', 'false');
      }
    });

    var path = location.pathname.replace(/\/$/, '') || '/';
    header.querySelectorAll('.nav a').forEach(function (a) {
      var href = a.getAttribute('href');
      var active = href === path || (href === '/shop' && path === '/product');
      if (active) {
        a.classList.add('is-active');
        a.setAttribute('aria-current', 'page');
      }
    });
    updateBadge();
  }

  window.addEventListener('storage', function (e) {
    if (e.key === CART_KEY) {
      updateBadge();
      document.dispatchEvent(new CustomEvent('cart:external'));
    }
  });
  window.addEventListener('pageshow', updateBadge);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initHeader);
  else initHeader();
})();
