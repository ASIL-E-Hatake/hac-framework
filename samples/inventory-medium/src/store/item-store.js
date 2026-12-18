// 品目のデータ（data/items.json）の読み書き。業務のルールはここに書かない（src/services/）。
const path = require('node:path');
const { readJson, writeJson } = require('./json-store');

function createItemStore(dataDir) {
  const file = path.join(dataDir, 'items.json');

  function all() {
    return readJson(file, []);
  }

  function get(id) {
    return all().find((i) => i.id === id) || null;
  }

  // 同じ id があれば置き換え、なければ末尾に足す。保存した品目を返す。
  function save(item) {
    const items = all();
    const idx = items.findIndex((i) => i.id === item.id);
    if (idx === -1) items.push(item);
    else items[idx] = item;
    writeJson(file, items);
    return item;
  }

  return { all, get, save };
}

module.exports = { createItemStore };
