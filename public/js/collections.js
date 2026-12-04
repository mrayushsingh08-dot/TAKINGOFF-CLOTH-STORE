(function () {
  'use strict';
  var esc = Shop.esc;
  var grid = document.getElementById('collection-grid');

  Shop.api('/api/categories')
    .then(function (d) {
      var cats = d.categories.filter(function (c) { return c.count > 0; });
      if (!cats.length) {
        grid.innerHTML = '<p class="muted">Collections will appear here soon.</p>';
        return;
      }
      grid.innerHTML = cats
        .map(function (c) {
          return (
            '<a class="collection-tile" href="/shop?category=' + encodeURIComponent(c.name) + '">' +
            '<div class="media"><img src="' + esc(Shop.img(c.image, 600)) + '" alt="" loading="lazy" width="480" height="600"></div>' +
            '<h3>' + esc(c.name) + '</h3><span>' + c.count + (c.count === 1 ? ' product' : ' products') + '</span></a>'
          );
        })
        .join('');
    })
    .catch(function (err) { grid.innerHTML = '<p class="muted">' + esc(err.message) + '</p>'; });
})();
