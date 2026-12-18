// API の結合テスト。一時フォルダのデータで、ポート 0（空いているポート）にサーバーを立てる。
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');
const { makeDataDir, fixedNow } = require('./helpers/tmp-data');

async function start(t) {
  const { dir, cleanup } = makeDataDir();
  const server = createApp({ dataDir: dir, now: fixedNow });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(() => (cleanup(), resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path, { method = 'GET', body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const type = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() };
  };
}

test('GET /api/items と絞り込み', async (t) => {
  const call = await start(t);
  const all = await call('/api/items');
  assert.equal(all.status, 200);
  assert.equal(all.body.length, 4);
  const q = await call(`/api/items?q=${encodeURIComponent('テープ')}`);
  assert.deepEqual(q.body.map((i) => i.id), ['C-310']);
});

test('GET /api/items/:id と 404', async (t) => {
  const call = await start(t);
  const ok = await call('/api/items/A-100');
  assert.equal(ok.body.priceText, '180円');
  const ng = await call('/api/items/Z-999');
  assert.equal(ng.status, 404);
  assert.match(ng.body.error, /Z-999/);
});

test('POST /api/items と PATCH /api/items/:id', async (t) => {
  const call = await start(t);
  const created = await call('/api/items', { method: 'POST', body: { id: 'F-001', name: '軍手', price: 120 } });
  assert.equal(created.status, 201);
  assert.equal(created.body.qty, 0);
  const patched = await call('/api/items/F-001', { method: 'PATCH', body: { price: 150 } });
  assert.equal(patched.body.priceText, '150円');
  const bad = await call('/api/items/F-001', { method: 'PATCH', body: { qty: 5 } });
  assert.equal(bad.status, 400);
});

test('入庫・出庫で在庫数が変わる', async (t) => {
  const call = await start(t);
  const r = await call('/api/items/A-101/receive', { method: 'POST', body: { qty: 5 } });
  assert.equal(r.status, 200);
  assert.equal(r.body.qty, 13);
  const s = await call('/api/items/A-101/ship', { method: 'POST', body: { qty: 3 } });
  assert.equal(s.body.qty, 10);
  const over = await call('/api/items/A-101/ship', { method: 'POST', body: { qty: 100 } });
  assert.equal(over.status, 409);
  assert.equal((await call('/api/items/A-101')).body.qty, 10);
});

test('入力の誤りは 400', async (t) => {
  const call = await start(t);
  assert.equal((await call('/api/items/A-101/receive', { method: 'POST', body: { qty: 'x' } })).status, 400);
  assert.equal((await call('/api/items/A-101/receive', { method: 'POST', body: '{broken' })).status, 400);
  assert.equal((await call('/api/low-stock?threshold=abc')).status, 400);
});

test('GET /api/low-stock', async (t) => {
  const call = await start(t);
  assert.deepEqual((await call('/api/low-stock')).body.map((i) => i.id), ['B-200', 'A-101']);
  assert.deepEqual((await call('/api/low-stock?threshold=0')).body.map((i) => i.id), ['B-200']);
});

test('ない API は 404、違うメソッドは 405', async (t) => {
  const call = await start(t);
  assert.equal((await call('/api/nothing')).status, 404);
  const r = await call('/api/items/A-100', { method: 'DELETE' });
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('allow'), 'GET, PATCH');
});

test('画面のファイルを返し、public/ の外は返さない', async (t) => {
  const call = await start(t);
  const index = await call('/');
  assert.equal(index.status, 200);
  assert.match(index.body, /在庫一覧/);
  assert.equal((await call('/item.js')).status, 200);
  assert.equal((await call('/%2e%2e/package.json')).status, 404);
  assert.equal((await call('/nothing.html')).status, 404);
});
