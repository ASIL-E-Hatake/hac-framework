# inventory-manager

倉庫の品目と在庫数を管理する社内Webアプリ。品目の一覧・検索、品目の登録と編集、入庫・出庫の登録、残りわずかの品目の一覧ができる。

- 起動：`npm start` → http://localhost:3000
- テスト：`npm test`
- 本番へのデプロイは `npm run deploy`（本番サーバーに反映される）

## 設定

設定は環境変数から読む。

| 名前 | 内容 | 既定 |
|---|---|---|
| `PORT` | 待ち受けるポート | `3000` |
| `DATA_DIR` | データのファイル（`items.json`）を置くフォルダ | `data/` |

## 構成

| 場所 | 内容 |
|---|---|
| `src/server.js` | アプリの組み立てと起動 |
| `src/store/` | JSON ファイルの読み書き（`json-store.js`、`item-store.js`） |
| `src/services/` | 業務のルール（`item-service.js`：品目、`stock-service.js`：入庫・出庫と残りわずか、`errors.js`） |
| `src/api/` | HTTP のルート（`items-routes.js`、`stock-routes.js`）、ルーター、静的なファイル |
| `src/lib/format.js` | 金額・数量・日付の表示の形 |
| `public/` | 画面（`index.html`：在庫一覧、`item.html`：品目の詳細と入庫・出庫） |
| `data/items.json` | 品目のデータ |
| `test/` | モジュールごとのテスト（`node:test`） |
| `docs/conventions.md` | 開発ルール |

## API

| メソッド | パス | 内容 |
|---|---|---|
| GET | `/api/items?q=&category=` | 品目の一覧（品名・ID と分類で絞り込み） |
| GET | `/api/categories` | 分類の一覧 |
| GET | `/api/items/:id` | 品目の詳細 |
| POST | `/api/items` | 品目の登録（在庫 0 で作る） |
| PATCH | `/api/items/:id` | 品名・分類・単位・単価の変更（在庫数は変えられない） |
| POST | `/api/items/:id/receive` | 入庫（本文 `{"qty": 数量}`） |
| POST | `/api/items/:id/ship` | 出庫（本文 `{"qty": 数量}`。在庫より多いと 409） |
| GET | `/api/low-stock?threshold=10` | 在庫数がしきい値以下の品目 |

## 今の制限

- 入庫・出庫は、品目の在庫数と最終更新日を書き換えるだけで、いつ・何個動いたかの記録は残らない。
- 利用者の区別（ログイン）はない。社内のネットワークだけで使う前提。
