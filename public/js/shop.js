(function () {
  'use strict';
  var esc = Shop.esc;
  var grid = document.getElementById('product-grid');
  var chipsBox = document.getElementById('category-chips');
  var searchInput = document.getElementById('search-input');
  var sortSelect = document.getElementById('sort-select');
  var countEl = document.getElementById('result-count');
  var emptyEl = document.getElementById('empty-state');

  var params = new URLSearchParams(location.search);
  var state = {
    q: (params.get('q') || '').slice(0, 60),
    category: params.get('category') || '',
    sort: ['newest', 'price_asc', 'price_desc'].indexOf(params.get('sort')) >= 0 ? params.get('sort') : 'newest',
  };
  var requestId = 0;

  searchInput.value = state.q;
  sortSelect.value = state.sort;

  function syncUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('category', state.category);
    if (state.sort !== 'newest') p.set('sort', state.sort);
    var qs = p.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
  }

  function renderChips(categories) {
    var all = '<button type="button" class="chip' + (state.category ? '' : ' is-active') + '" data-category="">All</button>';
    chipsBox.innerHTML =
      all +
      categories
        .filter(function (c) { return c.count > 0 || c.name === state.category; })
        .map(function (c) {
          return '<button type="button" class="chip' + (c.name === state.category ? ' is-active' : '') + '" data-category="' + esc(c.name) + '">' + esc(c.name) + '<small>' + c.count + '</small></button>';
        })
        .join('');
  }

  function load() {
    var id = ++requestId;
    grid.setAttribute('aria-busy', 'true');
    var qs = new URLSearchParams({ sort: state.sort });
    if (state.q) qs.set('q', state.q);
    if (state.category) qs.set('category', state.category);
    Shop.api('/api/products?' + qs.toString())
      .then(function (data) {
        if (id !== requestId) return; // a newer request replaced this one
        grid.innerHTML = data.products.map(Shop.productCard).join('');
        grid.hidden = data.products.length === 0;
        emptyEl.hidden = data.products.length !== 0;
        countEl.textContent = data.total + (data.total === 1 ? ' product' : ' products') + (state.category ? ' in ' + state.category : '');
        grid.setAttribute('aria-busy', 'false');
      })
      .catch(function (err) {
        if (id !== requestId) return;
        grid.innerHTML = '';
        emptyEl.hidden = false;
        emptyEl.querySelector('h2').textContent = 'Could not load products';
        emptyEl.querySelector('p').textContent = err.message;
        countEl.textContent = '';
      });
  }

  function changed() {
    syncUrl();
    load();
  }

  chipsBox.addEventListener('click', function (e) {
    var btn = e.target.closest('.chip');
    if (!btn) return;
    state.category = btn.getAttribute('data-category');
    chipsBox.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('is-active', c === btn); });
    changed();
  });
  sortSelect.addEventListener('change', function () {
    state.sort = sortSelect.value;
    changed();
  });
  var onType = Shop.debounce(function () {
    state.q = searchInput.value.trim();
    changed();
  }, 300);
  searchInput.addEventListener('input', onType);
  document.getElementById('search-form').addEventListener('submit', function (e) {
    e.preventDefault();
    state.q = searchInput.value.trim();
    changed();
  });
  document.getElementById('reset-filters').addEventListener('click', function () {
    state.q = '';
    state.category = '';
    searchInput.value = '';
    chipsBox.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('is-active', c.getAttribute('data-category') === ''); });
    changed();
  });

  Shop.api('/api/categories').then(function (d) { renderChips(d.categories); }).catch(function () { renderChips([]); });
  load();
})();
