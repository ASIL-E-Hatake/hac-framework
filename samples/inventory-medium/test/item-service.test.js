const test = require('node:test');
const assert = require('node:assert/strict');
const { createItemStore } = require('../src/store/item-store');
const { createItemService } = require('../src/services/item-service');
const { ValidationError, NotFoundError, ConflictError } = require('../src/services/errors');
const { makeDataDir, fixedNow } = require('./helpers/tmp-data');

function setup(t) {
  const { dir, cleanup } = makeDataDir();
  t.after(cleanup);
  const store = createItemStore(dir);
  return { store, service: createItemService(store, { now: fixedNow }) };
}

test('list は表示用の項目を付ける', (t) => {
  const { service } = setup(t);
  const a = service.list().find((i) => i.id === 'A-100');
  assert.equal(a.priceText, '180円');
  assert.equal(a.qtyText, '120枚');
  assert.equal(a.updatedText, '2026-11-30');
});

test('list は品名・ID と分類で絞り込む', (t) => {
  const { service } = setup(t);
  assert.deepEqual(service.list({ q: '段ボール' }).map((i) => i.id), ['A-100', 'A-101']);
  assert.deepEqual(service.list({ q: 'c-3' }).map((i) => i.id), ['C-310']);
  assert.deepEqual(service.list({ category: '消耗品' }).map((i) => i.id), ['C-310']);
});

test('get はない品目で NotFoundError', (t) => {
  const { service } = setup(t);
  assert.throws(() => service.get('Z-999'), NotFoundError);
});

test('create は在庫 0 で登録し、日付を今日にする', (t) => {
  const { service, store } = setup(t);
  const item = service.create({ id: 'F-001', name: ' 軍手 ', price: 120, unit: '双' });
  assert.equal(item.qty, 0);
  assert.equal(item.name, '軍手');
  assert.equal(item.category, '未分類');
  assert.equal(item.updatedAt, '2026-12-16');
  assert.equal(store.get('F-001').unit, '双');
});

test('create の入力の誤り', (t) => {
  const { service } = setup(t);
  assert.throws(() => service.create({ id: 'bad', name: 'x', price: 1 }), ValidationError);
  assert.throws(() => service.create({ id: 'F-001', name: '', price: 1 }), ValidationError);
  assert.throws(() => service.create({ id: 'F-001', name: 'x', price: -1 }), ValidationError);
  assert.throws(() => service.create({ id: 'A-100', name: 'x', price: 1 }), ConflictError);
});

test('update は品名・単価を変え、在庫数は変えさせない', (t) => {
  const { service } = setup(t);
  const item = service.update('C-310', { price: 250 });
  assert.equal(item.price, 250);
  assert.equal(item.qty, 342);
  assert.equal(item.updatedAt, '2026-12-16');
  assert.throws(() => service.update('C-310', { qty: 1 }), ValidationError);
  assert.throws(() => service.update('Z-999', { price: 1 }), NotFoundError);
});

test('categories は重複なしで並べる', (t) => {
  const { service } = setup(t);
  assert.deepEqual(service.categories(), ['梱包資材', '消耗品']);
});
