(function () {
  'use strict';
  var esc = Shop.esc;

  function fill(sectionId, gridId, products, hideWhenEmpty) {
    var section = document.getElementById(sectionId);
    var grid = document.getElementById(gridId);
    if (!products.length && hideWhenEmpty) {
      section.hidden = true;
      return;
    }
    if (!products.length) {
      grid.innerHTML = '<p class="muted">No products yet. Please check back soon.</p>';
      return;
    }
    grid.innerHTML = products.map(Shop.productCard).join('');
    section.hidden = false;
  }

  Shop.api('/api/products?featured=1&limit=8')
    .then(function (d) { fill('featured-section', 'featured-grid', d.products, true); })
    .catch(function () {});

  Shop.api('/api/products?sort=newest&limit=8')
    .then(function (d) { fill('new-section', 'new-grid', d.products, false); })
    .catch(function (e) {
      document.getElementById('new-grid').innerHTML = '<p class="muted">' + esc(e.message) + '</p>';
    });

  Shop.api('/api/categories')
    .then(function (d) {
      var cats = d.categories.filter(function (c) { return c.count > 0; });
      if (!cats.length) return;
      document.getElementById('category-row').innerHTML = cats
        .slice(0, 4)
        .map(function (c) {
          return (
            '<a class="category-tile" href="/shop?category=' + encodeURIComponent(c.name) + '">' +
            '<img src="' + esc(Shop.img(c.image, 500)) + '" alt="" loading="lazy" width="400" height="300">' +
            '<span>' + esc(c.name) + '</span></a>'
          );
        })
        .join('');
      document.getElementById('categories-section').hidden = false;
    })
    .catch(function () {});
})();
