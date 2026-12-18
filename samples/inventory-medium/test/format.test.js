const test = require('node:test');
const assert = require('node:assert/strict');
const { formatPrice, formatQty, formatDate } = require('../src/lib/format');

test('formatPrice は 3 桁ごとにカンマを入れて「円」を付ける', () => {
  assert.equal(formatPrice(180), '180円');
  assert.equal(formatPrice(12800), '12,800円');
  assert.equal(formatPrice(0), '0円');
  assert.equal(formatPrice(-1500), '-1,500円');
});

test('formatPrice は整数でなければエラー', () => {
  assert.throws(() => formatPrice(1.5), TypeError);
});

test('formatQty は単位を付ける', () => {
  assert.equal(formatQty(14, '枚'), '14枚');
  assert.equal(formatQty(3), '3');
});

test('formatDate は ISO 8601（YYYY-MM-DD）で返す', () => {
  assert.equal(formatDate('2026-12-01'), '2026-12-01');
  assert.equal(formatDate(new Date('2026-12-16T03:00:00Z')), '2026-12-16');
  assert.throws(() => formatDate('not a date'), TypeError);
});
