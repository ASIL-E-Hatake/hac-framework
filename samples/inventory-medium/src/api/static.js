// public/ の静的なファイルを返す。public/ の外のファイルは返さない。
const fs = require('node:fs');
const path = require('node:path');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function serveStatic(publicDir, pathname, res) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = path.resolve(publicDir, rel);
  const type = TYPES[path.extname(file)];
  if (!file.startsWith(path.resolve(publicDir) + path.sep) || !type || !fs.existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('見つかりません');
  }
  res.writeHead(200, { 'Content-Type': type });
  res.end(fs.readFileSync(file));
}

module.exports = { serveStatic };
