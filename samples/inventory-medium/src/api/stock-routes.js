// 入庫・出庫と、残りわずかの API。
const { sendJson, readJsonBody } = require('./http');
const { ValidationError } = require('../services/errors');

function toInt(value, name) {
  const n = Number(value);
  if (!Number.isInteger(n)) throw new ValidationError(`${name} は整数で入力してください`);
  return n;
}

function registerStockRoutes(router, { stockService }) {
  router.add('POST', '/api/items/:id/receive', async (req, res, { params }) => {
    const body = await readJsonBody(req);
    sendJson(res, 200, stockService.receive(params.id, toInt(body.qty, '数量')));
  });

  router.add('POST', '/api/items/:id/ship', async (req, res, { params }) => {
    const body = await readJsonBody(req);
    sendJson(res, 200, stockService.ship(params.id, toInt(body.qty, '数量')));
  });

  router.add('GET', '/api/low-stock', async (req, res, { query }) => {
    const t = query.get('threshold');
    sendJson(res, 200, t === null ? stockService.lowStock() : stockService.lowStock(toInt(t, 'しきい値')));
  });
}

module.exports = { registerStockRoutes };
