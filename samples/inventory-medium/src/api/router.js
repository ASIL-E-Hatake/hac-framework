// 小さなルーター。パターンの「:name」の部分を params に入れて handler に渡す。

function compile(pattern) {
  const names = [];
  const source = pattern
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        names.push(part.slice(1));
        return '([^/]+)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { re: new RegExp(`^${source}$`), names };
}

function createRouter() {
  const routes = [];

  function add(method, pattern, handler) {
    routes.push({ method, ...compile(pattern), handler });
  }

  // 一致したら { handler, params }、パスは一致してメソッドが違えば { allowed }、なければ null。
  function match(method, pathname) {
    const allowed = [];
    for (const r of routes) {
      const m = r.re.exec(pathname);
      if (!m) continue;
      if (r.method !== method) {
        allowed.push(r.method);
        continue;
      }
      const params = {};
      r.names.forEach((n, i) => (params[n] = decodeURIComponent(m[i + 1])));
      return { handler: r.handler, params };
    }
    return allowed.length ? { allowed } : null;
  }

  return { add, match };
}

module.exports = { createRouter };
