// アプリの組み立てと起動。store → services → api の順に作って渡す。
const http = require('node:http');
const path = require('node:path');
const { createItemStore } = require('./store/item-store');
const { createItemService } = require('./services/item-service');
const { createStockService } = require('./services/stock-service');
const { createRouter } = require('./api/router');
const { registerItemRoutes } = require('./api/items-routes');
const { registerStockRoutes } = require('./api/stock-routes');
const { serveStatic } = require('./api/static');
const { sendError, sendJson } = require('./api/http');

const PUBLIC_DIR = path.join(__dirname, '../public');
const DEFAULT_DATA_DIR = path.join(__dirname, '../data');

function createApp({ dataDir = DEFAULT_DATA_DIR, now } = {}) {
  const itemStore = createItemStore(dataDir);
  const itemService = createItemService(itemStore, { now });
  const stockService = createStockService(itemStore, { now });

  const router = createRouter();
  registerItemRoutes(router, { itemService });
  registerStockRoutes(router, { stockService });

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (!url.pathname.startsWith('/api/')) return serveStatic(PUBLIC_DIR, url.pathname, res);
      const found = router.match(req.method, url.pathname);
      if (!found) return sendJson(res, 404, { error: 'API が見つかりません' });
      if (found.allowed) {
        res.setHeader('Allow', found.allowed.join(', '));
        return sendJson(res, 405, { error: 'このメソッドは使えません' });
      }
      await found.handler(req, res, { params: found.params, query: url.searchParams });
    } catch (err) {
      sendError(res, err);
    }
  });
}

if (require.main === module) {
  // 設定は環境変数から読む（README の「設定」）。
  const port = Number(process.env.PORT) || 3000;
  const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : DEFAULT_DATA_DIR;
  createApp({ dataDir }).listen(port, () => console.log(`在庫管理: http://localhost:${port}`));
}

module.exports = { createApp };
