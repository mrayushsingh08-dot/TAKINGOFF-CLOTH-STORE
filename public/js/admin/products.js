(function () {
  'use strict';
  var esc = Admin.esc;
  var SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
  var MAX_PHOTOS = 8;

  var listBox = document.getElementById('product-list');
  var dialog = document.getElementById('product-dialog');
  var form = document.getElementById('product-form');
  var errorBox = document.getElementById('product-error');
  var saveBtn = document.getElementById('save-product');
  var photoGrid = document.getElementById('photo-grid');
  var searchInput = document.getElementById('product-search');

  var products = [];
  var editing = null; // product being edited (null = adding)
  var existing = []; // [{id,url}] photos already saved
  var removedIds = [];
  var newFiles = []; // [{file,url}]
  var query = '';

  /* ---------- list ---------- */
  function rowHtml(p) {
    var chips = p.sizes.length
      ? p.sizes.map(function (s) { return '<span class="' + (s.stock === 0 ? 'zero' : '') + '">' + esc(s.size) + ': ' + s.stock + '</span>'; }).join('')
      : '<span>No sizes</span>';
    var tags = (p.soldOut ? '<span class="tag tag-soldout">Sold out</span>' : '') + (p.isFeatured ? '<span class="tag tag-featured">Featured</span>' : '');
    return (
      '<article class="prow" data-id="' + p.id + '">' +
      '<img src="' + esc(Admin.img(p.images[0])) + '" alt="" width="64" height="85">' +
      '<div class="prow-main"><span class="prow-name">' + esc(p.name) + '</span>' +
      '<span class="prow-meta"><span>' + esc(p.category) + '</span><strong>' + Admin.money(p.sellingPrice) + '</strong>' +
      (p.mrp > p.sellingPrice ? '<s class="muted">' + Admin.money(p.mrp) + '</s>' : '') + tags + '</span>' +
      '<div class="stock-chips" aria-label="Stock by size">' + chips + '</div></div>' +
      '<div class="prow-actions">' +
      '<button type="button" class="btn btn-outline btn-sm" data-action="edit">Edit</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-action="soldout">' + (p.markedSoldOut ? 'Mark available' : 'Mark sold out') + '</button>' +
      '<button type="button" class="btn btn-outline btn-sm btn-danger" data-action="delete">Delete</button></div></article>'
    );
  }

  function renderList() {
    if (!products.length) {
      listBox.innerHTML = '<div class="empty"><h2>' + (query ? 'No matching products' : 'No products yet') + '</h2><p>' + (query ? 'Try another search.' : 'Add your first product to start selling.') + '</p></div>';
      return;
    }
    listBox.innerHTML = '<div class="row-list">' + products.map(rowHtml).join('') + '</div>';
  }

  var categories = [];
  function load() {
    return Admin.api('/api/admin/products' + (query ? '?q=' + encodeURIComponent(query) : ''))
      .then(function (d) {
        products = d.products;
        categories = d.categories;
        renderList();
      })
      .catch(function (e) { listBox.innerHTML = '<p class="muted">' + esc(e.message) + '</p>'; });
  }

  var timer;
  searchInput.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(function () { query = searchInput.value.trim(); load(); }, 300);
  });
  document.getElementById('product-search-form').addEventListener('submit', function (e) {
    e.preventDefault();
    query = searchInput.value.trim();
    load();
  });

  listBox.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = Number(btn.closest('.prow').getAttribute('data-id'));
    var p = products.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var action = btn.getAttribute('data-action');

    if (action === 'edit') openForm(p);
    if (action === 'soldout') {
      Admin.api('/api/admin/products/' + id + '/sold-out', { method: 'PATCH', json: { soldOut: !p.markedSoldOut } })
        .then(function () { Admin.toast(p.markedSoldOut ? 'Product is available again.' : 'Product marked as sold out.'); return load(); })
        .catch(function (err) { Admin.toast(err.message, 'error'); });
    }
    if (action === 'delete') {
      Admin.confirm('Delete "' + p.name + '"? It will disappear from your store and its photos will be removed. Old orders are kept. This cannot be undone.', 'Yes, delete')
        .then(function (ok) {
          if (!ok) return;
          return Admin.api('/api/admin/products/' + id, { method: 'DELETE', json: {} })
            .then(function () { Admin.toast('Product deleted.'); return load(); })
            .catch(function (err) { Admin.toast(err.message, 'error'); });
        });
    }
  });

  /* ---------- form ---------- */
  function buildSizeInputs(sizes) {
    var byName = {};
    (sizes || []).forEach(function (s) { byName[s.size] = s.stock; });
    document.getElementById('sizes-grid').innerHTML = SIZES.map(function (s) {
      var v = byName[s] === undefined ? '' : byName[s];
      return '<label>' + s + '<input type="number" min="0" max="100000" step="1" inputmode="numeric" data-size="' + s + '" value="' + v + '" placeholder="–" aria-label="Stock for size ' + s + '"></label>';
    }).join('');
  }

  function renderPhotos() {
    var html = existing.map(function (img, i) {
      return '<div class="photo"><img src="' + esc(Admin.img(img.url)) + '" alt="">' +
        '<button type="button" class="x" data-remove-existing="' + img.id + '" aria-label="Remove photo">×</button>' +
        (i === 0 ? '<span class="cover-tag">Cover</span>' : '<button type="button" class="cover-btn" data-cover="' + img.id + '">Make cover</button>') + '</div>';
    }).join('');
    html += newFiles.map(function (f, i) {
      return '<div class="photo is-new"><img src="' + f.url + '" alt="">' +
        '<button type="button" class="x" data-remove-new="' + i + '" aria-label="Remove photo">×</button></div>';
    }).join('');
    photoGrid.innerHTML = html || '<p class="muted help">No photos yet.</p>';
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
    errorBox.scrollIntoView({ block: 'nearest' });
  }

  function openForm(p) {
    editing = p || null;
    existing = p ? p.imageDetails.slice() : [];
    removedIds = [];
    newFiles.forEach(function (f) { URL.revokeObjectURL(f.url); });
    newFiles = [];
    errorBox.hidden = true;
    form.reset();
    document.getElementById('dialog-title').textContent = p ? 'Edit product' : 'Add product';

    var sel = document.getElementById('f-category');
    sel.innerHTML = '<option value="">Select category</option>' + categories.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
    buildSizeInputs(p ? p.sizes : []);

    if (p) {
      form.name.value = p.name;
      form.category.value = p.category;
      form.sellingPrice.value = p.sellingPrice;
      form.mrp.value = p.mrp > p.sellingPrice ? p.mrp : '';
      form.description.value = p.description;
      form.isFeatured.checked = p.isFeatured;
      form.isSoldOut.checked = p.markedSoldOut;
    }
    renderPhotos();
    dialog.showModal();
  }

  document.getElementById('add-product').addEventListener('click', function () { openForm(null); });
  document.getElementById('dialog-close').addEventListener('click', function () { dialog.close(); });
  document.getElementById('dialog-cancel').addEventListener('click', function () { dialog.close(); });

  /* ---------- photos: camera + gallery, shrunk in the browser before upload ---------- */
  function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return Promise.resolve(file);
    return createImageBitmap(file)
      .then(function (bmp) {
        var max = 1600;
        var scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
        if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(bmp.width * scale);
        canvas.height = Math.round(bmp.height * scale);
        canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
        return new Promise(function (resolve) {
          canvas.toBlob(function (blob) {
            resolve(blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file);
          }, 'image/jpeg', 0.86);
        });
      })
      .catch(function () { return file; });
  }

  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    var room = MAX_PHOTOS - existing.length - newFiles.length;
    if (files.length > room) {
      Admin.toast('You can add up to ' + MAX_PHOTOS + ' photos per product.', 'error');
      files = files.slice(0, Math.max(room, 0));
    }
    return Promise.all(files.map(shrink)).then(function (done) {
      done.forEach(function (f) { newFiles.push({ file: f, url: URL.createObjectURL(f) }); });
      renderPhotos();
    });
  }

  var cameraInput = document.getElementById('camera-input');
  var galleryInput = document.getElementById('gallery-input');
  document.getElementById('take-photo').addEventListener('click', function () { cameraInput.click(); });
  document.getElementById('choose-photos').addEventListener('click', function () { galleryInput.click(); });
  [cameraInput, galleryInput].forEach(function (input) {
    input.addEventListener('change', function () {
      addFiles(input.files).then(function () { input.value = ''; });
    });
  });

  photoGrid.addEventListener('click', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-remove-new')) {
      var i = Number(t.getAttribute('data-remove-new'));
      URL.revokeObjectURL(newFiles[i].url);
      newFiles.splice(i, 1);
      renderPhotos();
    } else if (t.hasAttribute('data-remove-existing')) {
      var id = Number(t.getAttribute('data-remove-existing'));
      removedIds.push(id);
      existing = existing.filter(function (x) { return x.id !== id; });
      renderPhotos();
    } else if (t.hasAttribute('data-cover')) {
      var coverId = Number(t.getAttribute('data-cover'));
      var pick = existing.filter(function (x) { return x.id === coverId; })[0];
      existing = [pick].concat(existing.filter(function (x) { return x.id !== coverId; }));
      form.dataset.coverId = String(coverId); // applied after saving
      renderPhotos();
    }
  });

  /* ---------- save ---------- */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    errorBox.hidden = true;

    var sizes = [];
    document.querySelectorAll('#sizes-grid input').forEach(function (inp) {
      if (inp.value.trim() !== '') sizes.push({ size: inp.getAttribute('data-size'), stock: Number(inp.value) });
    });
    if (form.name.value.trim().length < 2) return showError('Enter a product name.');
    if (!form.category.value) return showError('Choose a category.');
    if (!/^\d+$/.test(form.sellingPrice.value.replace(/,/g, '').trim())) return showError('Enter the selling price in whole rupees.');
    if (!sizes.length) return showError('Enter the stock for at least one size.');
    if (existing.length + newFiles.length < 1) return showError('Please add at least one photo.');

    var data = new FormData();
    data.append('name', form.name.value);
    data.append('category', form.category.value);
    data.append('sellingPrice', form.sellingPrice.value);
    data.append('mrp', form.mrp.value);
    data.append('description', form.description.value);
    data.append('sizes', JSON.stringify(sizes));
    data.append('isFeatured', form.isFeatured.checked ? 'true' : 'false');
    data.append('isSoldOut', form.isSoldOut.checked ? 'true' : 'false');
    data.append('removeImageIds', JSON.stringify(removedIds));
    newFiles.forEach(function (f) { data.append('images', f.file, f.file.name); });

    saveBtn.disabled = true;
    saveBtn.textContent = newFiles.length ? 'Uploading photos…' : 'Saving…';
    var url = editing ? '/api/admin/products/' + editing.id : '/api/admin/products';
    var coverId = form.dataset.coverId ? Number(form.dataset.coverId) : null;
    delete form.dataset.coverId;

    Admin.api(url, { method: editing ? 'PUT' : 'POST', form: data })
      .then(function (res) {
        if (editing && coverId && removedIds.indexOf(coverId) === -1) {
          return Admin.api('/api/admin/products/' + editing.id + '/images/' + coverId + '/cover', { method: 'POST', json: {} }).then(function () { return res; });
        }
        return res;
      })
      .then(function () {
        dialog.close();
        Admin.toast(editing ? 'Product updated.' : 'Product added.');
        return load();
      })
      .catch(function (err) { showError(err.message); })
      .then(function () {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save product';
      });
  });

  // click on the dark backdrop closes the dialog
  dialog.addEventListener('mousedown', function (e) { if (e.target === dialog) dialog.close(); });

  Admin.ready.then(load);
})();
