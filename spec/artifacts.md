# HAC 永続データ形式 v0.3

[hac-core.md](hac-core.md) §4 で定めた永続データのファイル形式。AI製品に依存しない。

v0.2 からの変更点（後方互換。移行作業は不要）：

- 複数のリポジトリをまとめた作業場所（ワークスペース）の配置を加えた（§1.1）。`system.md` と `repos/<名前>.md` を加えた（§4.1）。
- ヘッダーの版を v0.3 にした。v0.1・v0.2 のファイルはそのまま読める。

v0.1 から v0.2 への変更点（後方互換）：

- ラベルの付け方を全テンプレートで統一した（decisions に `[DECIDED]`、status の Ongoing にラベル、CONFLICT と状態の分離）。
- バージョン管理（§8）と、ファイルごとの更新規則（§9）を追加した。

## 1. 配置

```
<project>/.hac/
├─ project.md      # チーム共有：プロジェクトの理解
├─ decisions.md    # チーム共有：有効な決定事項（DECIDED）
├─ status.md       # チーム共有：進行中の取り組み・未解決の疑問・CONFLICT
├─ .gitignore      # local/ を除外する（ルートの .gitignore は変更しない）
└─ local/          # 個人用（git管理外）
   ├─ state.md     # 個人の作業状態・次回への引き継ぎ
   └─ backup/      # 移行前のバックアップ（§8）
```

- 共有ファイル（project / decisions / status）は git にコミットし、チームで共有する。
- `local/` は `.hac/.gitignore` で除外する。ルートの `.gitignore` は変更しない。
- `.hac/` が存在することが「このプロジェクトはHACを初期化済み」の目印になる。

### 1.1 ワークスペース（複数のリポジトリ）

ルートの下の `repos/` に、Git のリポジトリが 1 つ以上ある場合の配置。ルート自体は Git で管理しない。案件の資料（`projects/`）は別の Git リポジトリとして共有する。

```
<root>/
├─ CLAUDE.md          # HAC の区画（system.md と decisions.md を読み込む）
├─ .hac/
│  ├─ system.md       # チーム共有：システム全体の理解（毎回読み込む）
│  ├─ repos/<名前>.md # チーム共有：リポジトリごとの理解（必要な時に読む）
│  ├─ decisions.md    # システム全体で 1 つ
│  ├─ status.md       # システム全体で 1 つ
│  ├─ .gitignore
│  └─ local/
├─ repos/             # ソースのリポジトリ群（HAC は変更しない）
│  └─ <名前>/
└─ projects/          # 案件の資料（別の Git リポジトリ。/hac:kickoff が使う）
   ├─ members.md      # メンバーの一覧（名前・役割・技術だけ）
   ├─ templates/      # 資料の書式
   └─ <案件のフォルダ>/kickoff.md
```

- `.hac/` と CLAUDE.md の HAC の区画は、ルートにだけ置く。各リポジトリの中には置かない。
- `decisions.md`・`status.md` で 1 つのリポジトリに関わる項目には、リポジトリ名を付ける。
- `projects/<案件>/kickoff.md` の書式は `/hac:kickoff` の SKILL.md の標準の書式による。秘密情報・個人の情報を書かない規則（§2）は kickoff.md にも当てはめる（振り分けに要る名前は書いてよい）。

## 2. 共通規則

- **言語**：人間が読むファイルなので、利用者の言語で書く。ラベルと見出しの識別子は英語のまま。
- **ヘッダー**：各ファイルの2行目に `<!-- hac v<major>.<minor> | updated: YYYY-MM-DD -->` を置く。
- **秘密情報禁止**：パスワード、APIキー、トークン、認証情報を含む URL、個人情報を書かない。必要なら「`.env` の `DB_URL` を参照」のように**場所だけ**を書く。URL に認証情報が含まれる場合は `https://***@host/...` のように伏せる。
- **重複禁止**：コードを読めば分かる情報（全ファイルの一覧など）は書かない。
- **目安の長さ**（超えたら要約・整理する。絶対条件ではない）

| ファイル | 目安 |
|---|---|
| project.md | 120行 |
| system.md | 120行 |
| repos/<名前>.md | 120行 |
| decisions.md | 有効な決定 40件 |
| status.md | 60行 |
| local/state.md | 40行 |

## 3. ラベル規則（全ファイル共通）

| 種類 | 書式 | 必須の付記 |
|---|---|---|
| 事実・推定・仮定・不明 | 項目の先頭に `[VERIFIED]` `[INFERRED]` `[ASSUMED]` `[UNKNOWN]` のいずれか1つ | VERIFIED と INFERRED は根拠（`file:line`、コマンドなど） |
| 決定 | `[DECIDED]` | 決定日と理由。任意で決定者・出典（発言した場所、PR、議事録など） |
| 矛盾 | `[CONFLICT]` に続けて状態 `[open]` または `[resolved]` | 各情報源の内容と根拠。resolved には解決の根拠 |
| 未解決の疑問 | `Q-xxx [UNKNOWN]`。回答が得られたら `[resolved]` を付けてよい | 推奨する答えや対応。resolved には根拠 |

- 1つの項目に付ける知識の状態ラベルは1つだけ。
- `[CONFLICT]` は status.md の中だけで使う。project.md では知識の状態ラベルを付けたうえで、「（C-001 参照）」のように矛盾の番号を示す。
- ラベルのない項目は、人間が書いた自由記述とみなす。AI は変更しない（§9）。

## 4. project.md

```markdown
# Project: <名前>
<!-- hac v0.3 | updated: 2026-12-07 -->

## Purpose
- [INFERRED] 社内向けの在庫管理Web API（README.md:3, src/routes/）

## Stack
- [VERIFIED] TypeScript 5.6 / Node.js 22 / Express 5（package.json）

## Commands
- [VERIFIED] test: `npm test`（package.json scripts）
- [UNKNOWN] 本番デプロイの手順

## Structure
<!-- 新しく参加した人が知るべき要点のみ。全ファイルの一覧は書かない -->
- [INFERRED] src/routes/ = APIエンドポイント、src/db/ = DBアクセス層

## Conventions
- [VERIFIED] ESLint + Prettier（.eslintrc.json）

## Constraints
- [DECIDED] 外部APIへの送信は禁止（D-002）

## L3 operations
<!-- 「コマンドが存在する」「対象が本番である」「本番に影響することを確認した」を区別する -->
- [VERIFIED] `npm run deploy` が存在する（package.json）。対象: [INFERRED] 本番（README.md:6 の記述のみ）

## Pointers
- 設計資料: docs/architecture.md
```

### 4.1 system.md と repos/<名前>.md（ワークスペース）

- `system.md`：システムの目的と利用者、リポジトリの一覧（名前・役割・技術・場所・ブランチ・commit）、リポジトリの間のつながり、リポジトリをまたぐ決まり事、L3 操作、各リポジトリのファイルへの案内。リポジトリの一覧は Git から得た事実なので、ラベルを付けない。
- `repos/<名前>.md`：project.md と同じ書式。ヘッダーに調べた時点のブランチと commit を記す：`<!-- hac v0.3 | updated: YYYY-MM-DD | branch: <ブランチ> | commit: <commit> -->`。再実行の際は、commit が変わったリポジトリと、新しいリポジトリだけを調べ直す。

## 5. decisions.md

有効な決定だけを置く。1件1行を基本とする。

```markdown
# Decisions
<!-- hac v0.3 | updated: 2026-12-07 -->
<!-- 有効な決定のみ。置き換えた決定は decisions-archive.md に移す -->

- D-001 [DECIDED] (2026-12-07) 日付はISO 8601形式で表示する。理由: 海外拠点との共有のため。決定者: 開発リーダー / 出典: 2026-12-07 のセッションでの発言
- D-002 [DECIDED] (2026-12-07) 外部APIへの送信を禁止する。理由: 顧客データの社外持ち出し防止
```

- 番号は再利用しない。
- 決定を置き換えるときは（人間の指示がある場合に限る）、新しい決定に「D-001 を置き換え」と書き、古い決定を `decisions-archive.md` に移す。
- `decisions-archive.md` は通常の作業では読み込まない。

## 6. status.md

```markdown
# Team status
<!-- hac v0.3 | updated: 2026-12-07 -->

## Ongoing
- [VERIFIED] 認証方式を JWT へ移行中。5モジュール中3つ完了（src/auth/ の差分）

## Open questions
- Q-001 [UNKNOWN] 本番デプロイの手順。推奨: 担当者に確認して project.md に追記

## Conflicts
- C-001 [CONFLICT] [open] (2026-12-07) 日付形式
  - decisions D-001: ISO 8601
  - コード: src/utils/date.ts は `MM/DD/YYYY` を出力（src/utils/date.ts:12）
  - 影響: レポート画面の改修時に判断が必要
```

- 解決した CONFLICT は `[resolved]` にして解決の根拠を書き、解決内容を decisions または project に反映する。次の整理のときに status から削除してよい。

## 7. local/state.md

個人のセッション再開用。チームが知るべき事項は status / decisions に書く。

```markdown
# State
<!-- hac v0.3 | updated: 2026-12-07 -->

## Objective
- 在庫一覧画面の検索を使いやすくする（依頼: 「この画面、もう少し使いやすくできない？」）

## Done
- 検索欄にインクリメンタル検索を追加（src/pages/Inventory.tsx）

## Next
- 絞り込み条件の保存（未着手）

## Pending confirmation
- [ASSUMED] 検索は品名のみ対象。品番も対象にするかは未確認
```

- 作業が完了したら、該当項目を削除する。履歴として残さない（履歴は git にある）。
- セッション開始時の要約では、Objective・Next・Pending confirmation を優先し、Done は優先度を下げる。

## 8. バージョン管理

- **識別**：各ファイルのヘッダーの `hac v<major>.<minor>` で形式を識別する。ヘッダーがないファイルは v0.1 とみなす。
- **互換性**：同じ major 内の minor の更新は後方互換とする。読む側は、知らない節や項目を削除せずに保持する。
- **未知のバージョン**：実装が対応する major より新しい major を見つけた場合、`.hac/` を**読み取り専用**として扱い、何も変更せず、利用者にツールの更新を促す（MUST）。
- **移行**：major が変わる移行、または既存ファイルの構造を変える変更は、次の手順でだけ行う。
  1. 変更内容を提示し、人間の承認を得る。
  2. 変更前のファイルを `local/backup/<YYYY-MM-DD>/` にコピーする。
  3. DECIDED の項目は文言を変えずにすべて引き継ぐ（MUST）。
- **今回の実装範囲**：識別、未知バージョンでの読み取り専用化、承認とバックアップの手順（Bootstrap の手順として）。自動移行ツールは将来対応とする。

## 9. 更新規則

既存ファイルを丸ごと置き換えてはならない。AI が更新してよい範囲はファイルごとに次のとおり。

| ファイル | 更新してよい | 更新してはならない |
|---|---|---|
| project.md、system.md、repos/<名前>.md | 項目の追加。VERIFIED / INFERRED / ASSUMED / UNKNOWN の項目を、新しい根拠に基づいて更新する。機械的な古さの修正 | DECIDED の項目。ラベルのない人間の記述 |
| decisions.md | 人間が明示した決定の追記 | 既存の項目（文言、順序、番号）。置き換えは人間の指示がある場合だけ |
| status.md | 項目の追加。根拠を示したうえでの `[resolved]` への変更 | 根拠のない削除・書き換え |
| local/state.md | 本人の作業状態の更新（完了した項目の削除を含む） | — |
| projects/<案件>/kickoff.md | /hac:kickoff の区切りで人が判断した内容の記録。引き継ぎでは「進み具合」だけ | 人の判断のない区切りを通ったことにすること。前提の差し戻しの「管理者の判断と理由」を AI が埋めること |

製品固有の設定ファイル（Claude Code の CLAUDE.md、settings.json など）の更新規則は、各アダプタで定める。
