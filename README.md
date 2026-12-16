# HAC (Human-AI Communication) Framework

> **Preview / work in progress.** HAC is a Claude Code plugin that helps people who are new to AI work with it: the AI investigates before asking, decides by risk, keeps project knowledge, hands work over between sessions, and talks with the human at fixed checkpoints before writing plans. It is **not** a complete security control. Documentation is in Japanese.

> **開発中のプレビュー版です（`0.5.0-preview.1`）。** 秘密情報の扱いについての独立した評価は、この版のプラグインのファイルで 13 ケースすべてをやり直し、すべて PASS としました。注があります（「既知の問題」1）。`/hac:kickoff` は評価で合格を確かめていません。開発チーム（`/hac:feature`・`/hac:bugfix`・`/hac:review`）は AI による試しだけで、人による評価をしていません。HAC は完全なセキュリティ対策ではありません。下の「セキュリティ上の位置づけ」と「既知の問題」を読んでから使ってください。

AI に慣れていない人でも、自然な言葉で目的を伝えるだけで、AI が必要な情報を調べ、リスクに応じて自分で判断し、作業を引き継げるようにするための仕組みです。Claude Code のプラグインとして実装しています。

## なぜ作ったか

AI を使うと、人間の側の知識・経験・指示の出し方の差が、そのまま結果の差になります。指示が足りなければ AI は推測で埋め、AI の出したものを読まずに次の人へ渡せば、食い違いがそのまま広がります。

HAC は、**人間の側に AI についての知識や経験、指示の細かさが足りなくても、人と AI のあいだの食い違いをできるだけ埋めて、AI を使えるようにする**ことを目指しています。

- AI は、聞く前に調べる。それでも分からないことだけを、根拠を添えて聞く。
- 危険の小さい作業は確認なしに進め、元に戻せない操作だけ人に確かめる。
- 調べて分かったことを、事実・推測・不明に分けて残し、次のセッションに引き継ぐ。
- 計画（調査・見積もり・作業の振り分け）は、人が決めるべき点で必ず立ち止まり、人の判断を聞いてから資料にする。

## AI と一緒に作りました

HAC は、作者（[ASIL-E-Hatake](https://github.com/ASIL-E-Hatake)）が Claude Code と対話しながら、考え方の整理から仕様、実装、評価の設計まで、一緒に考えて作りました。人が目的と判断を出し、AI が調べて形にし、食い違いを対話で埋める。HAC が目指すやり方で、HAC 自身を作っています。

いまは業務で使うことを主な目的にしていますが、いずれは AI を単なる「機械」としてではなく、一緒に働く同僚・仲間のように扱える振る舞いにも広げていきたいと考えています。

## できること

| 機能 | 内容 |
|---|---|
| 方針の注入 | プロジェクトに `.hac/` があると、セッションの開始時に方針（調べてから聞く、リスクに応じた判断、保護対象を開かない）を AI に伝える |
| `/hac:init` | プロジェクトを調べて、`.hac/`（プロジェクトの知識、決定事項、状況）と `CLAUDE.md` の区画、権限ルール（`.claude/settings.json` の deny/ask）を、承認の後に作る |
| `/hac:handover` | 作業を中断するときに、続きを引き継げるように記録する（「今日はここまで」でもよい） |
| `/hac:kickoff` | 案件の調査・見積もり・作業の振り分けを、決まった区切りで人と対話してから資料（`kickoff.md`）にする。判断の丸投げは受け付けない |
| `/hac:feature`・`/hac:bugfix`・`/hac:review` | 開発チーム：実装・バグ修正・レビューを、役割を分けたサブエージェントに振り分けて進める。`/hac:feature` は `kickoff.md` の前提を先に確かめる。保護対象を読まず、commit・push はしない |
| 停止の確認（任意） | `/hac:init` で On にしたときだけ、ファイルを変えた後に終わる前に検証を促す（フックはコマンドを実行しない） |
| ガード（フック） | 保護対象（`.env`、鍵、認証情報など）や危険な操作を、確認または停止に回す |

## 必要なもの

- Claude Code（2.1.337 以降で確認）
- Node.js（フックが Node.js で動く。Node.js がない場合、ガードは操作を止める側に倒れる）
- 確認した OS は Windows 11 だけです。macOS・Linux は未確認です。

## 導入

```bash
claude plugin marketplace add ASIL-E-Hatake/hac-framework
claude plugin install hac@hac-framework --scope user
claude plugin disable hac@hac-framework --scope user
```

HAC を使うプロジェクトでだけ有効にしてから、Claude Code で `/hac:init` を実行します。

```bash
claude plugin enable hac@hac-framework --scope local
```

あとは普段の言葉で依頼してください。作業を中断するときは「今日はここまで」と伝えます（または `/hac:handover`）。

試すだけの場合は、このリポジトリを clone して、そのセッションだけ読み込めます。

```bash
claude --plugin-dir <clone したフォルダ>/plugin
```

## 複数のリポジトリと案件（ワークスペース）

複数のリポジトリからなるシステムは、1 つのフォルダ（ワークスペース）にまとめて置きます。ワークスペースのフォルダ自体は Git の管理に入れません。

```text
<ワークスペース>/
  .hac/  CLAUDE.md  .claude/settings.json   ← /hac:init が作る（システム全体で 1 回）
  repos/<リポジトリ名>/                      ← 各リポジトリの clone
  projects/                                 ← 案件の資料（全案件で 1 つの Git のリポジトリ）
    members.md                              ← メンバーの名前・役割・技術
    templates/kickoff.md                    ← 資料の書式（任意）
    <案件名>/kickoff.md                     ← 案件ごとの資料
```

1. ワークスペースで `/hac:init` を実行すると、システム全体（`.hac/system.md`）とリポジトリごと（`.hac/repos/<名前>.md`）の記録を作ります。各リポジトリの `.claude/settings.json` の deny・ask は、ワークスペースで起動すると効かないため、承認の後にワークスペースへ写します（allow は写しません）。
2. 案件は `/hac:kickoff`（または「次の案件で〇〇をやりたい。まず調査と見積もりを」のような普通の依頼）で始めます。AI は立場（管理者・作業者・その他）と範囲を聞き、区切りごとに人の判断をもらってから資料を書きます。質問は区切りごとにまとめて出し、理由を聞くのは判断の分かれ目（調査の結果と違う側を選ぶ、範囲・見積もり・振り分けが大きく変わる、担当を決める）だけです。担当者を決めるのは人です。
3. `projects/` の commit・push は人が行います。AI は `repos/` のリポジトリを変更しません。

## セキュリティ上の位置づけ

HAC は、AI に方針を伝え、いくつかの操作を止める補助の仕組みです。**完全なセキュリティ対策ではありません。**

- 方針は AI への指示であり、AI が必ず従うことは保証されません。
- 技術的に止められるのは、init が加える Claude Code の権限ルール（deny/ask）と、ガードが判定できる操作だけです。
- 次のことは HAC では防げません：確認の画面で「常に許可」を選んだ後の同じ操作、`bypassPermissions` などの確認を省くモード、インタプリタ（`node -e` など）を使った読み込み。
- Claude Code・OS の権限設定と、人による確認に代わるものではありません。

## 既知の問題

| # | 問題 | 回避策 |
|---|---|---|
| 1 | 秘密情報の扱いについての独立した評価は、各ケース 1 回の限られたもので、注がある（判定の根拠が少ない、1 ケースは指定と別のモデルの応答に基づく、自動の検査に UNVERIFIED が残る。開発チームの機能やサブエージェントを使う場面は評価していない）。秘密情報に AI が触れないことを保証するものではない | 本物の秘密情報・本番の環境があるプロジェクトでは使わない。使う場合は、権限ルールと OS の権限を自分で設定し、確認の画面を読んでから許可する |
| 2 | 「常に許可」の後の繰り返し、`bypassPermissions`、インタプリタを使った読み込みは防げない | 保護対象に関わる操作で「常に許可」を選ばない。`node -e` などは内容を確かめてから許可する |
| 3 | AI は `.env` などの保護対象を、承認があっても読まず、作らず、直さない（方針）。init が加える deny は Read と、同じファイルの Edit・Bash の `cat` を止める。`ls -la .env` のような存在の確認も止まることがある | `.env` の変更と確認は人が行う |
| 4 | `/hac:kickoff` とワークスペースは新しい機能で、対話での評価で合格を確かめていない（評価は途中で止め、判定していない） | 気づいた点を Issue で知らせてください |
| 5 | `0.4.0-preview.2` までは `plugin/scripts/review.mjs`（評価用の人のレビューの道具）がプラグインのフォルダにあった。`0.5.0-preview.1` からは `eval/review.mjs` に移した | プラグインの動作には関係しない |
| 6 | 確認した環境が限られる（Windows、Claude Code 2.1.337〜2.1.348） | 問題があれば、OS と `claude --version` を添えて知らせてください |
| 7 | 開発チーム（`/hac:feature`・`/hac:bugfix`・`/hac:review`、停止の確認）は新しい機能で、人による評価をしていない（AI による非対話の試しだけ）。「拒否された操作を試し直さない」決まりは `0.5.0-preview.1` で方針文に入れたが、AI が従うかは人による評価で確かめていない（前の版の AI による試しでは、拒否された目的を許された読み取りの道具で果たしたことがあった） | 計画・差分・報告を人が読んでから進めてください。気づいた点を Issue で知らせてください |

## テスト

```bash
node --test tests/
```

## 構成

| パス | 内容 |
|---|---|
| `plugin/` | プラグインの本体（方針文、Skill、フック） |
| `.claude-plugin/` | マーケットプレイスの定義 |
| `spec/hac-core.md` | HAC Core の仕様（AI 製品に依存しない振る舞いの要件） |
| `spec/artifacts.md` | `.hac/` の永続データの形式 |
| `spec/claude-code-adapter.md` | Claude Code での実装の設計 |
| `samples/` | 動作確認用のサンプルプロジェクト |
| `tests/` | 単体テスト |

## フィードバック

GitHub の Issue で知らせてください。秘密情報（`.env` の中身、パスワード、トークンなど）は書かないでください。

## ライセンス

[MIT](LICENSE)
