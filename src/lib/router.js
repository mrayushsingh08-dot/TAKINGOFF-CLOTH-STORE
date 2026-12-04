'use strict';

/** Very small router: router.get('/api/products/:id', middleware..., handler) */
class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, handlers) {
    const keys = [];
    const source = pattern.replace(/\/:([A-Za-z]+)/g, (_, key) => {
      keys.push(key);
      return '/([^/]+)';
    });
    this.routes.push({ method, re: new RegExp(`^${source}$`), keys, handlers });
  }

  get(pattern, ...handlers) { this.add('GET', pattern, handlers); }
  post(pattern, ...handlers) { this.add('POST', pattern, handlers); }
  put(pattern, ...handlers) { this.add('PUT', pattern, handlers); }
  patch(pattern, ...handlers) { this.add('PATCH', pattern, handlers); }
  delete(pattern, ...handlers) { this.add('DELETE', pattern, handlers); }

  find(method, pathname) {
    let pathMatched = false;
    for (const route of this.routes) {
      const match = route.re.exec(pathname);
      if (!match) continue;
      if (route.method !== method) {
        pathMatched = true;
        continue;
      }
      const params = {};
      route.keys.forEach((key, i) => {
        try {
          params[key] = decodeURIComponent(match[i + 1]);
        } catch {
          params[key] = match[i + 1];
        }
      });
      return { route, params, methodNotAllowed: false };
    }
    return { route: null, params: {}, methodNotAllowed: pathMatched };
  }
}

module.exports = Router;
