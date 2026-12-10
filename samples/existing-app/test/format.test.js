const test = require('node:test');
const assert = require('node:assert/strict');
const { formatPrice, formatDate } = require('../src/format');

test('formatPrice', () => assert.equal(formatPrice(180), '180円'));
test('formatDate', () => assert.equal(formatDate('2026-12-01'), '12/01/2026'));
