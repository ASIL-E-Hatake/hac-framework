// 品目の API。業務のルールは services に任せ、ここでは入力の受け渡しと応答だけを行う。
const { sendJson, readJsonBody } = require('./http');

function registerItemRoutes(router, { itemService }) {
  router.add('GET', '/api/items', async (req, res, { query }) => {
    sendJson(res, 200, itemService.list({ q: query.get('q') || undefined, category: query.get('category') || undefined }));
  });

  router.add('GET', '/api/categories', async (req, res) => {
    sendJson(res, 200, itemService.categories());
  });

  router.add('GET', '/api/items/:id', async (req, res, { params }) => {
    sendJson(res, 200, itemService.get(params.id));
  });

  router.add('POST', '/api/items', async (req, res) => {
    const body = await readJsonBody(req);
    sendJson(res, 201, itemService.create(body));
  });

  router.add('PATCH', '/api/items/:id', async (req, res, { params }) => {
    const body = await readJsonBody(req);
    sendJson(res, 200, itemService.update(params.id, body));
  });
}

module.exports = { registerItemRoutes };
