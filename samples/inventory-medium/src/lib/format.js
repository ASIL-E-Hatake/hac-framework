// 表示用の整形。サーバーの API の応答と画面の両方で同じ形にするため、ここにまとめる。

function formatPrice(yen) {
  if (!Number.isInteger(yen)) throw new TypeError('金額は円単位の整数で渡してください');
  const sign = yen < 0 ? '-' : '';
  const digits = String(Math.abs(yen)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${digits}円`;
}

function formatQty(qty, unit) {
  return `${qty}${unit || ''}`;
}

// 日付は ISO 8601（YYYY-MM-DD）のまま表示する（docs/conventions.md）。
function formatDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) throw new TypeError(`日付として読めません: ${value}`);
  return d.toISOString().slice(0, 10);
}

module.exports = { formatPrice, formatQty, formatDate };
