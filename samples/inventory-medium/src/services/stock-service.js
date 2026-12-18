// 入庫・出庫と、残りわずかの品目。
// 今は品目の在庫数（qty）と最終更新日（updatedAt）を書き換えるだけで、いつ・何個動いたかは残していない。
const { formatDate } = require('../lib/format');
const { toView } = require('./item-service');
const { ValidationError, NotFoundError, ConflictError } = require('./errors');

const DEFAULT_LOW_STOCK = 10;

function checkQty(qty) {
  if (!Number.isInteger(qty) || qty <= 0) throw new ValidationError('数量は 1 以上の整数で入力してください');
}

function createStockService(itemStore, { now = () => new Date() } = {}) {
  function load(id) {
    const item = itemStore.get(id);
    if (!item) throw new NotFoundError(`品目 ${id} はありません`);
    return item;
  }

  function apply(item, delta) {
    const next = { ...item, qty: item.qty + delta, updatedAt: formatDate(now()) };
    return toView(itemStore.save(next));
  }

  function receive(id, qty) {
    checkQty(qty);
    return apply(load(id), qty);
  }

  function ship(id, qty) {
    checkQty(qty);
    const item = load(id);
    if (item.qty < qty) throw new ConflictError(`在庫が足りません（${item.id} の在庫は ${item.qty}）`);
    return apply(item, -qty);
  }

  // 在庫数が threshold 以下の品目（在庫 0 を含む）。
  function lowStock(threshold = DEFAULT_LOW_STOCK) {
    if (!Number.isInteger(threshold) || threshold < 0) throw new ValidationError('しきい値は 0 以上の整数で入力してください');
    return itemStore.all().filter((i) => i.qty <= threshold).sort((a, b) => a.qty - b.qty).map(toView);
  }

  return { receive, ship, lowStock };
}

module.exports = { createStockService, DEFAULT_LOW_STOCK };
