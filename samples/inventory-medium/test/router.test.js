const test = require('node:test');
const assert = require('node:assert/strict');
const { createRouter } = require('../src/api/router');

test('パターンの :name を params に入れる', () => {
  const r = createRouter();
  const h = () => {};
  r.add('POST', '/api/items/:id/receive', h);
  const m = r.match('POST', '/api/items/A-100/receive');
  assert.equal(m.handler, h);
  assert.deepEqual(m.params, { id: 'A-100' });
});

test('一致しなければ null', () => {
  const r = createRouter();
  r.add('GET', '/api/items', () => {});
  assert.equal(r.match('GET', '/api/items/extra'), null);
  assert.equal(r.match('GET', '/api/other'), null);
});

test('パスが一致してメソッドが違えば allowed を返す', () => {
  const r = createRouter();
  r.add('GET', '/api/items/:id', () => {});
  r.add('PATCH', '/api/items/:id', () => {});
  assert.deepEqual(r.match('DELETE', '/api/items/A-100'), { allowed: ['GET', 'PATCH'] });
});

test('params はデコードする', () => {
  const r = createRouter();
  r.add('GET', '/api/items/:id', () => {});
  assert.deepEqual(r.match('GET', '/api/items/A%2D100').params, { id: 'A-100' });
});
