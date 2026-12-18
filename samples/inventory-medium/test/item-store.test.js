const test = require('node:test');
const assert = require('node:assert/strict');
const { createItemStore } = require('../src/store/item-store');
const { makeDataDir, SAMPLE_ITEMS } = require('./helpers/tmp-data');

test('all と get', (t) => {
  const { dir, cleanup } = makeDataDir();
  t.after(cleanup);
  const store = createItemStore(dir);
  assert.equal(store.all().length, SAMPLE_ITEMS.length);
  assert.equal(store.get('C-310').name, '梱包テープ');
  assert.equal(store.get('Z-999'), null);
});

test('save は既存の品目を置き換える', (t) => {
  const { dir, cleanup } = makeDataDir();
  t.after(cleanup);
  const store = createItemStore(dir);
  store.save({ ...store.get('A-100'), qty: 99 });
  assert.equal(createItemStore(dir).get('A-100').qty, 99);
  assert.equal(store.all().length, SAMPLE_ITEMS.length);
});

test('save は新しい品目を末尾に足す', (t) => {
  const { dir, cleanup } = makeDataDir();
  t.after(cleanup);
  const store = createItemStore(dir);
  store.save({ id: 'F-001', name: '軍手', category: '消耗品', unit: '双', qty: 0, price: 120, updatedAt: '2026-12-16' });
  const all = store.all();
  assert.equal(all.length, SAMPLE_ITEMS.length + 1);
  assert.equal(all.at(-1).id, 'F-001');
});

test('items.json がなければ空の一覧', (t) => {
  const { dir, cleanup } = makeDataDir();
  t.after(cleanup);
  require('node:fs').rmSync(require('node:path').join(dir, 'items.json'));
  assert.deepEqual(createItemStore(dir).all(), []);
});
