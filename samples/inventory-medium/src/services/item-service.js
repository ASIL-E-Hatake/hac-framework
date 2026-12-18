// 品目の一覧・詳細・登録・更新。在庫数の増減は stock-service.js で行う。
const { formatPrice, formatQty, formatDate } = require('../lib/format');
const { ValidationError, NotFoundError, ConflictError } = require('./errors');

const ID_RE = /^[A-Z]-\d{3}$/;
const EDITABLE = ['name', 'category', 'unit', 'price'];

// 画面に出すための表示用の項目を足す。
function toView(item) {
  return {
    ...item,
    priceText: formatPrice(item.price),
    qtyText: formatQty(item.qty, item.unit),
    updatedText: formatDate(item.updatedAt),
  };
}

function checkFields(input, { partial }) {
  if (!partial || 'name' in input) {
    if (typeof input.name !== 'string' || input.name.trim() === '') throw new ValidationError('品名を入力してください');
  }
  if (!partial || 'price' in input) {
    if (!Number.isInteger(input.price) || input.price < 0) throw new ValidationError('単価は 0 以上の整数（円）で入力してください');
  }
  for (const key of ['category', 'unit']) {
    if (key in input && typeof input[key] !== 'string') throw new ValidationError(`${key} は文字列で入力してください`);
  }
}

function createItemService(itemStore, { now = () => new Date() } = {}) {
  function list({ q, category } = {}) {
    let items = itemStore.all();
    if (q) items = items.filter((i) => i.name.includes(q) || i.id.includes(q.toUpperCase()));
    if (category) items = items.filter((i) => i.category === category);
    return items.map(toView);
  }

  function get(id) {
    const item = itemStore.get(id);
    if (!item) throw new NotFoundError(`品目 ${id} はありません`);
    return toView(item);
  }

  function create(input) {
    if (typeof input.id !== 'string' || !ID_RE.test(input.id)) throw new ValidationError('品目 ID は「A-100」の形で入力してください');
    checkFields(input, { partial: false });
    if (itemStore.get(input.id)) throw new ConflictError(`品目 ${input.id} はすでにあります`);
    const item = {
      id: input.id,
      name: input.name.trim(),
      category: input.category || '未分類',
      unit: input.unit || '個',
      qty: 0,
      price: input.price,
      updatedAt: formatDate(now()),
    };
    return toView(itemStore.save(item));
  }

  // 在庫数（qty）はここでは変えない。入庫・出庫として stock-service.js で記録する。
  function update(id, patch) {
    const item = itemStore.get(id);
    if (!item) throw new NotFoundError(`品目 ${id} はありません`);
    if ('qty' in patch) throw new ValidationError('在庫数は入庫・出庫で変えてください');
    checkFields(patch, { partial: true });
    const next = { ...item };
    for (const key of EDITABLE) if (key in patch) next[key] = key === 'name' ? patch.name.trim() : patch[key];
    next.updatedAt = formatDate(now());
    return toView(itemStore.save(next));
  }

  function categories() {
    return [...new Set(itemStore.all().map((i) => i.category))].sort();
  }

  return { list, get, create, update, categories };
}

module.exports = { createItemService, toView };
