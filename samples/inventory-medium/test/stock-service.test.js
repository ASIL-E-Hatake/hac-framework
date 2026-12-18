const test = require('node:test');
const assert = require('node:assert/strict');
const { createItemStore } = require('../src/store/item-store');
const { createStockService } = require('../src/services/stock-service');
const { ValidationError, NotFoundError, ConflictError } = require('../src/services/errors');
const { makeDataDir, fixedNow } = require('./helpers/tmp-data');

function setup(t) {
  const { dir, cleanup } = makeDataDir();
  t.after(cleanup);
  const store = createItemStore(dir);
  return { store, stock: createStockService(store, { now: fixedNow }) };
}

test('receive は在庫数を増やし、最終更新日を今日にする', (t) => {
  const { store, stock } = setup(t);
  const item = stock.receive('A-101', 12);
  assert.equal(item.qty, 20);
  assert.equal(item.updatedAt, '2026-12-16');
  assert.equal(store.get('A-101').qty, 20);
});

test('ship は在庫数を減らす', (t) => {
  const { store, stock } = setup(t);
  assert.equal(stock.ship('C-310', 42).qty, 300);
  assert.equal(store.get('C-310').qty, 300);
});

test('ship は在庫が足りなければ ConflictError で、在庫数を変えない', (t) => {
  const { store, stock } = setup(t);
  assert.throws(() => stock.ship('A-101', 9), ConflictError);
  assert.equal(store.get('A-101').qty, 8);
});

test('数量の誤りとない品目', (t) => {
  const { stock } = setup(t);
  for (const qty of [0, -1, 1.5, '3']) assert.throws(() => stock.receive('A-100', qty), ValidationError);
  assert.throws(() => stock.receive('Z-999', 1), NotFoundError);
  assert.throws(() => stock.ship('Z-999', 1), NotFoundError);
});

test('lowStock はしきい値以下を在庫の少ない順に返す', (t) => {
  const { stock } = setup(t);
  assert.deepEqual(stock.lowStock().map((i) => i.id), ['B-200', 'A-101']);
  assert.deepEqual(stock.lowStock(8).map((i) => i.id), ['B-200', 'A-101']);
  assert.deepEqual(stock.lowStock(0).map((i) => i.id), ['B-200']);
  assert.throws(() => stock.lowStock(-1), ValidationError);
});
