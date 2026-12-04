(function () {
  'use strict';
  var esc = Shop.esc;
  var form = document.getElementById('checkout-form');
  var submitBtn = document.getElementById('place-order');
  var formError = document.getElementById('form-error');
  var linesBox = document.getElementById('summary-lines');
  var CUSTOMER_KEY = 'store_customer_v1';
  var canCheckout = false;

  var STATES = [];

  function setFieldError(name, message) {
    var holder = form.querySelector('[data-error-for="' + name + '"]');
    var field = form.elements[name];
    if (holder) holder.textContent = message || '';
    if (field && field.closest) field.closest('.field').classList.toggle('has-error', Boolean(message));
  }
  function clearErrors() {
    form.querySelectorAll('[data-error-for]').forEach(function (el) { setFieldError(el.getAttribute('data-error-for'), ''); });
    formError.hidden = true;
  }
  function showFormError(message) {
    formError.textContent = message;
    formError.hidden = false;
    formError.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function normaliseMobile(v) {
    var d = String(v || '').replace(/[\s\-()]/g, '');
    if (d.indexOf('+91') === 0) d = d.slice(3);
    else if (d.indexOf('91') === 0 && d.length === 12) d = d.slice(2);
    else if (d.charAt(0) === '0' && d.length === 11) d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) ? d : null;
  }

  function validate() {
    var v = {};
    ['fullName', 'mobile', 'address', 'city', 'state', 'pincode', 'notes'].forEach(function (k) { v[k] = form.elements[k].value.trim(); });
    var errors = {};
    if (v.fullName.length < 2 || !/^[A-Za-zÀ-ɏऀ-ॿ][A-Za-zÀ-ɏऀ-ॿ\s.'-]+$/.test(v.fullName)) errors.fullName = 'Please enter your full name.';
    if (!normaliseMobile(v.mobile)) errors.mobile = 'Enter a valid 10-digit mobile number.';
    if (v.address.length < 10) errors.address = 'Please enter your complete delivery address.';
    if (v.city.length < 2) errors.city = 'Please enter your city.';
    if (!v.state) errors.state = 'Please choose your state.';
    if (!/^[1-9]\d{5}$/.test(v.pincode)) errors.pincode = 'Enter a valid 6-digit PIN code.';
    return { errors: errors, values: v };
  }

  function renderSummary(res) {
    linesBox.innerHTML = res.lines
      .map(function (l) {
        var bad = l.status !== 'ok';
        return (
          '<div class="sum-line"><img src="' + esc(Shop.img(l.image, 120)) + '" alt="" width="56" height="75">' +
          '<div><strong>' + esc(l.name) + '</strong><small>Size ' + esc(l.size) + ' · Qty ' + (bad ? l.adjustedQuantity || 0 : l.quantity) + '</small>' +
          (bad && l.message ? '<small style="color:var(--danger)">' + esc(l.message) + '</small>' : '') + '</div>' +
          '<span>' + (bad ? '' : Shop.money(l.lineTotal)) + '</span></div>'
        );
      })
      .join('');
    document.getElementById('sum-subtotal').textContent = Shop.money(res.subtotal);
    document.getElementById('sum-total').textContent = Shop.money(res.total);
  }

  function prefill() {
    try {
      var saved = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || 'null');
      if (!saved) return;
      ['fullName', 'mobile', 'address', 'city', 'state', 'pincode'].forEach(function (k) { if (saved[k]) form.elements[k].value = saved[k]; });
    } catch (e) { /* ignore */ }
  }

  function init() {
    var items = Shop.cart.read();
    if (!items.length) {
      location.replace('/cart');
      return;
    }
    Shop.config().then(function (cfg) {
      STATES = cfg.states;
      var select = form.elements.state;
      STATES.forEach(function (s) {
        var o = document.createElement('option');
        o.value = s;
        o.textContent = s;
        select.appendChild(o);
      });
      prefill();
    });

    Shop.api('/api/cart/validate', { method: 'POST', json: { items: items } })
      .then(function (res) {
        renderSummary(res);
        canCheckout = res.canCheckout;
        if (!res.canCheckout) {
          submitBtn.disabled = true;
          showFormError('Some items in your cart are no longer available. Please review your cart before placing the order.');
          formError.insertAdjacentHTML('beforeend', ' <a href="/cart" style="text-decoration:underline">Go to cart</a>');
        }
      })
      .catch(function (err) {
        linesBox.innerHTML = '<p class="muted">' + esc(err.message) + '</p>';
      });
  }

  form.addEventListener('input', function (e) {
    if (e.target.name) setFieldError(e.target.name, '');
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors();
    if (!canCheckout) return;
    var result = validate();
    var firstBad = Object.keys(result.errors)[0];
    if (firstBad) {
      Object.keys(result.errors).forEach(function (k) { setFieldError(k, result.errors[k]); });
      form.elements[firstBad].focus();
      return;
    }
    var v = result.values;
    var payload = {
      customer: { fullName: v.fullName, mobile: v.mobile, address: v.address, city: v.city, state: v.state, pincode: v.pincode },
      items: Shop.cart.read(),
      paymentMethod: form.elements.paymentMethod.value,
      notes: v.notes,
      website: form.elements.website.value,
    };
    submitBtn.disabled = true;
    submitBtn.textContent = 'Placing your order…';
    Shop.api('/api/orders', { method: 'POST', json: payload })
      .then(function (data) {
        try {
          sessionStorage.setItem('store_last_order', JSON.stringify(data.order));
          localStorage.setItem(CUSTOMER_KEY, JSON.stringify(payload.customer));
        } catch (err) { /* storage blocked: success page falls back gracefully */ }
        Shop.cart.clear();
        location.href = '/order-success?order=' + encodeURIComponent(data.order.orderNumber);
      })
      .catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Place order';
        if (err.status === 400 && err.details && typeof err.details === 'object') {
          Object.keys(err.details).forEach(function (k) { setFieldError(k, err.details[k]); });
          showFormError(err.message);
        } else if (err.status === 409 && err.details && err.details.items) {
          showFormError(err.details.items.map(function (i) { return i.message; }).join(' '));
          formError.insertAdjacentHTML('beforeend', ' <a href="/cart" style="text-decoration:underline">Update cart</a>');
        } else {
          showFormError(err.message);
        }
      });
  });

  init();
})();
