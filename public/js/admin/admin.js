/* Shared admin code: API helper with CSRF token, toasts, confirm dialog, logout, password change. */
(function () {
  'use strict';
  var Admin = (window.Admin = { csrf: null, username: null });

  Admin.esc = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  Admin.money = function (n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); };
  Admin.date = function (iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  };
  Admin.img = function (url) {
    var m = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(v\d+\/.*)$/.exec(url || '');
    return m ? m[1] + 'f_auto,q_auto,w_300/' + m[2] : url || '/img/placeholder.svg';
  };

  Admin.toast = function (message, type) {
    var box = document.getElementById('toasts');
    var el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' error' : '');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = message;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, type === 'error' ? 6000 : 3200);
  };

  /* options: { method, json, form }  -> parsed JSON; redirects to login on 401 */
  Admin.api = function (url, options) {
    options = options || {};
    var headers = { Accept: 'application/json' };
    if (Admin.csrf) headers['X-CSRF-Token'] = Admin.csrf;
    var init = { method: options.method || 'GET', headers: headers, credentials: 'same-origin' };
    if (options.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.json);
    } else if (options.form) {
      init.body = options.form; // browser sets the multipart boundary
    }
    return fetch(url, init).then(
      function (res) {
        return res.json().catch(function () { return null; }).then(function (data) {
          if (res.status === 401) {
            location.href = '/admin/login';
            throw new Error('Please log in again.');
          }
          if (!res.ok) {
            var err = new Error((data && data.error) || 'Something went wrong.');
            err.status = res.status;
            err.details = data && data.details;
            throw err;
          }
          return data;
        });
      },
      function () { throw new Error('Network problem. Please check your internet connection.'); }
    );
  };

  Admin.confirm = function (message, label) {
    return new Promise(function (resolve) {
      var dlg = document.createElement('dialog');
      dlg.className = 'dialog confirm-dialog';
      dlg.innerHTML = '<p></p><div class="row"><button type="button" class="btn btn-outline btn-sm" data-r="0">Cancel</button><button type="button" class="btn btn-dark btn-sm btn-danger" data-r="1"></button></div>';
      dlg.querySelector('p').textContent = message;
      dlg.querySelector('[data-r="1"]').textContent = label || 'Yes, continue';
      dlg.addEventListener('click', function (e) {
        var r = e.target.getAttribute && e.target.getAttribute('data-r');
        if (r !== null && r !== undefined || e.target === dlg) {
          dlg.close();
          dlg.remove();
          resolve(r === '1');
        }
      });
      dlg.addEventListener('cancel', function () { dlg.remove(); resolve(false); });
      document.body.appendChild(dlg);
      dlg.showModal();
      dlg.querySelector('[data-r="0"]').focus();
    });
  };

  Admin.ready = Admin.api('/api/admin/me').then(function (me) {
    Admin.csrf = me.csrfToken;
    Admin.username = me.username;
    return me;
  });

  function init() {
    var path = location.pathname.replace(/\/$/, '');
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      if (a.getAttribute('data-nav') === path) a.classList.add('is-active');
    });

    document.getElementById('logout-btn').addEventListener('click', function () {
      Admin.ready.then(function () {
        return Admin.api('/api/admin/logout', { method: 'POST', json: {} });
      }).then(function () { location.href = '/admin/login'; }).catch(function (e) { Admin.toast(e.message, 'error'); });
    });

    document.getElementById('change-password-btn').addEventListener('click', function () {
      var dlg = document.createElement('dialog');
      dlg.className = 'dialog confirm-dialog';
      dlg.innerHTML =
        '<form class="pw-form" style="display:grid;gap:12px;grid-template-rows:none"><h2 style="font-size:1.3rem">Change password</h2>' +
        '<div class="field"><label>Current password</label><input type="password" name="current" autocomplete="current-password" required></div>' +
        '<div class="field"><label>New password (min 8 characters)</label><input type="password" name="next" autocomplete="new-password" minlength="8" required></div>' +
        '<p class="form-error" hidden></p>' +
        '<div class="row" style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="btn btn-outline btn-sm" data-close>Cancel</button><button type="submit" class="btn btn-dark btn-sm">Save</button></div></form>';
      var form = dlg.querySelector('form');
      var err = dlg.querySelector('.form-error');
      dlg.querySelector('[data-close]').addEventListener('click', function () { dlg.close(); dlg.remove(); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        err.hidden = true;
        Admin.api('/api/admin/change-password', { method: 'POST', json: { currentPassword: form.current.value, newPassword: form.next.value } })
          .then(function () { dlg.close(); dlg.remove(); Admin.toast('Password changed. Other devices were signed out.'); })
          .catch(function (ex) { err.textContent = ex.message; err.hidden = false; });
      });
      document.body.appendChild(dlg);
      dlg.showModal();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
