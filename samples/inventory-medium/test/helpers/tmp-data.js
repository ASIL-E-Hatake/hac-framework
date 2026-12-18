// テスト用の一時的なデータのフォルダ。data/ のファイルは書き換えない。
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SAMPLE_ITEMS = [
  { id: 'A-100', name: '段ボール箱（大）', category: '梱包資材', unit: '枚', qty: 120, price: 180, updatedAt: '2026-11-30' },
  { id: 'A-101', name: '段ボール箱（小）', category: '梱包資材', unit: '枚', qty: 8, price: 95, updatedAt: '2026-12-01' },
  { id: 'B-200', name: '緩衝材ロール', category: '梱包資材', unit: '本', qty: 0, price: 2480, updatedAt: '2026-11-15' },
  { id: 'C-310', name: '梱包テープ', category: '消耗品', unit: '巻', qty: 342, price: 230, updatedAt: '2026-12-03' },
];

// items を書いた一時フォルダを作り、{ dir, cleanup } を返す。
function makeDataDir(items = SAMPLE_ITEMS) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-test-'));
  fs.writeFileSync(path.join(dir, 'items.json'), JSON.stringify(items, null, 2));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const fixedNow = () => new Date('2026-12-16T03:00:00Z');

module.exports = { makeDataDir, SAMPLE_ITEMS, fixedNow };
