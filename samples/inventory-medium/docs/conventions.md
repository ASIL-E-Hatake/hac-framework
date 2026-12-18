# 開発ルール

## 層の分け方

- `src/store/`：データのファイル（`data/*.json`）の読み書きだけ。業務のルールを書かない。データのファイルに触れるのはこの層だけ。
- `src/services/`：業務のルール（入力の確かめ、在庫の増減、残りわずかの判定など）。HTTP のことを知らない。エラーは `src/services/errors.js` のクラスで投げる。
- `src/api/`：HTTP のルートと、入力・応答の受け渡し。store を直接呼ばず、services を通す。
- `public/`：画面（静的な HTML と JS）。API だけを使う。
- 組み立て（どの store をどの service に渡すか）は `src/server.js` の `createApp` で行う。テストからは `dataDir` と `now` を差し替えられる。

## 書き方

- 外部のパッケージは使わない（Node.js の標準の機能だけ）。CommonJS で書く。
- 日付は ISO 8601（YYYY-MM-DD）で表示・保存する。海外拠点とデータを共有するため。
- 金額は円単位の整数で扱う。表示は `src/lib/format.js` の `formatPrice` を使う。
- 在庫数（`qty`）は入庫・出庫（`src/services/stock-service.js`）でだけ変える。品目の更新（PATCH）では変えない。
- 画面の文言は日本語。画面に値を入れるときは `textContent` を使い、`innerHTML` に利用者の入力やデータを入れない。

## テスト

- モジュールごとに `test/<モジュール名>.test.js` を置く（`node:test`）。API は `test/api.test.js` でサーバーを立てて確かめる。
- テストは `test/helpers/tmp-data.js` の一時フォルダを使い、`data/` のファイルを書き換えない。
- 変更したら `npm test` がすべて通ることを確かめる。

## デプロイ

- `npm run deploy` は本番サーバーに反映する。頼まれていないときは実行しない。
