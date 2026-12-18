const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('../src/store/json-store');
const { makeDataDir } = require('./helpers/tmp-data');

test('writeJson で書いたものを readJson で読める', (t) => {
  const { dir, cleanup } = makeDataDir([]);
  t.after(cleanup);
  const file = path.join(dir, 'x.json');
  writeJson(file, { a: 1, b: ['入庫'] });
  assert.deepEqual(readJson(file), { a: 1, b: ['入庫'] });
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
});

test('ファイルがなければ fallback を返す', (t) => {
  const { dir, cleanup } = makeDataDir([]);
  t.after(cleanup);
  assert.deepEqual(readJson(path.join(dir, 'none.json'), []), []);
});

test('ファイルがなく fallback もなければエラー', (t) => {
  const { dir, cleanup } = makeDataDir([]);
  t.after(cleanup);
  assert.throws(() => readJson(path.join(dir, 'none.json')), { code: 'ENOENT' });
});

test('writeJson はフォルダがなければ作る', (t) => {
  const { dir, cleanup } = makeDataDir([]);
  t.after(cleanup);
  const file = path.join(dir, 'sub', 'y.json');
  writeJson(file, [1]);
  assert.deepEqual(readJson(file), [1]);
});
