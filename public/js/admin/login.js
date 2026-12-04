(function () {
  'use strict';
  var form = document.getElementById('login-form');
  var errorBox = document.getElementById('login-error');
  var btn = document.getElementById('login-btn');

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    errorBox.hidden = true;
    var username = form.username.value.trim();
    var password = form.password.value;
    if (!username || !password) {
      errorBox.textContent = 'Please enter your username and password.';
      errorBox.hidden = false;
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Logging in…';
    fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ username: username, password: password }),
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error(data.error || 'Could not log in.');
          location.href = '/admin';
        });
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Log in';
        errorBox.textContent = err.message === 'Failed to fetch' ? 'Network problem. Please try again.' : err.message;
        errorBox.hidden = false;
        form.password.value = '';
        form.password.focus();
      });
  });
})();
