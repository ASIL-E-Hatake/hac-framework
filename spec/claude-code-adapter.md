# HAC Claude Code アダプタ設計 v0.2

[hac-core.md](hac-core.md) を Claude Code で実装するための設計。Claude Code 固有の仕様に依存する内容は、すべてこの文書に閉じ込める。Claude Code 2.1.295 以降を前提とする（PreToolUse の `onFailure: "block"` を使うため）。

本文中の Claude Code の挙動には、確認の程度を付ける。

| 表記 | 意味 |
|---|---|
| （実機確認） | このリポジトリで実際に動かして確認した |
| （文書） | Claude Code の公式文書に基づく。実機では未確認 |
| （未確認） | 確認できていない |

---

## 1. 方針

- **振る舞いは方針文で、安全性は権限機構で、継続性はファイルで実現する。**
- 独自の仕組みを作る前に、Claude Code の標準機能（CLAUDE.md、Skills、Hooks、permissions、プラグイン）で実現する。
- 現在の Claude が既定でうまく行うことは指示しない。方針文に書くのは、HAC が既定の挙動を**変えたい**点だけである。
- MVP の構成要素は次の6つだけ。

| 構成要素 | 置き場所 | 常時のコンテキスト消費 |
|---|---|---|
| 方針文 `policy.md` | プラグイン（SessionStart フックで注入） | あり（初期化済みプロジェクトのみ） |
| Skill `init` | プラグイン | ごく小さい（約60トークン。`disable-model-invocation: true`） |
| Skill `handover` | プラグイン | 説明文のみ（約110トークン） |
| Skill `kickoff` | プラグイン | 説明文のみ（約200トークンの見込み。未計測）。案件の調査・見積もり・作業の振り分けを、区切りごとの人との対話を経てから資料にする（proposals/2026-12-09-plan-dialogue-gates.md） |
| Hooks（SessionStart / PreToolUse） | プラグイン | SessionStart の注入内容のみ |
| CLAUDE.md の HAC ブロック、`.hac/`、権限ルール | 各プロジェクト | project.md と decisions.md（ワークスペースでは system.md と decisions.md） |

採用しなかったもの：

| 候補 | 不採用の理由 |
|---|---|
| 独自のサブエージェント（調査用） | 定義の説明文が全セッションで常時消費される。標準の `Explore` サブエージェントで足りる |
| `verify` Skill | 検証の観点は4行で書ける。方針文に含めるほうが確実に適用される |
| `.claude/rules/` の生成 | パスごとの規約がないプロジェクトでは不要 |
| MCP サーバー | ファイルの読み書きで足りる |
| Stop / SessionEnd フック | §4 参照 |
| init のテンプレートを別ファイルにすること | プラグインのディレクトリはプロジェクトの外にあるため、読むたびに許可を求められた（実機確認）。SKILL.md に統合した（kickoff の標準の書式も同じ理由で SKILL.md に置く） |

---

## 2. Claude Code 固有ファイルの更新規則

`.hac/` の更新規則は [artifacts.md §9](artifacts.md) に従う。Claude Code 固有のファイルは次のとおり。

| ファイル | 更新してよい | 更新してはならない |
|---|---|---|
| `CLAUDE.md` | `<!-- HAC:BEGIN` と `<!-- HAC:END -->` の間。マーカーがなければ末尾に追記。ファイルがなければ作成 | マーカーの外側。マーカーが重複している、または対応が取れていない場合は何も変更せずに報告する |
| `.claude/settings.json` | `permissions.deny` / `permissions.ask` への不足分の追加 | 既存のキー・値・要素・順序・書式。`allow` の追加。JSON として解析できない場合は何も変更せず、追加すべきルールを提示する |
| `.claude/settings.local.json` | なし | すべて（個人の設定） |

CLAUDE.md に追記するブロック：

```markdown
<!-- HAC:BEGIN v0.2 -->
## HAC
AI-maintained project knowledge. Verify against the code before relying on it; record mismatches as conflicts in .hac/status.md.
@.hac/project.md
@.hac/decisions.md
<!-- HAC:END -->
```

- プラグインが無効でも、CLAUDE.md からプロジェクトの知識は読み込まれる。外れるのは方針文と安全補助だけである（段階的な縮退）。
- status.md は取り込まない。SessionStart フックが「未解決の CONFLICT の件名」だけを注入する。
- `.claude/settings.json` への書き込みは、Claude Code 本体の保護によって、init の承認とは別に許可を求められる（実機確認）。HAC はこの保護を回避しない。

| CLAUDE.md に置く | 置かない（置き場所） |
|---|---|
| `.hac/project.md` と `decisions.md` の取り込み | 方針文（プラグインが注入する） |
| 既存の、人間が書いた内容（HAC は変更しない） | 個人の作業状態（`.hac/local/state.md`） |
| | 手順書（Skills）、一般的な良い習慣 |

---

## 3. 方針文（policy.md）

- `plugin/policy.md` に置き、SessionStart フックが初期化済みプロジェクトでだけ注入する。プロジェクトごとに複製しない。
- 内容は hac-core.md の振る舞い要件のうち、Claude の既定の挙動を変える必要があるものに絞る。
- hac-core §6.3 の「拒否された操作の扱い」は、方針文の Risk の節の 1 項目で実装する（2026-12-15、B-06）。読み取りの道具の細かい扱いと、報告の「拒否されたこと」・`DENIED:` の行は、開発チームのスキルとエージェントの決まり（チームの決まり）に置く。
- 英語で書く。日本語版より約300トークン少ない（実機確認。eval/context-cost.md）。
- セッション開始の時点では依頼の大きさが分からないため、T0 / T1 のセッションにも方針文は注入される。方針文自体が「小さなやり取りでは HAC の処理をしない」と指示することで、振る舞いへの影響を抑える。

---

## 4. Hooks の役割分担

前提：**Stop フックはセッション終了時ではなく、Claude の応答が終わるたびに実行される**（文書）。ここで state.md の更新を要求すると、小さな質問にまで引き継ぎ処理が発生する。

| 仕組み | 発火タイミング | HAC での役割 | 区分 |
|---|---|---|---|
| **SessionStart** | 起動・再開・`/clear`・圧縮後 | 初期化済みなら、方針文・個人の state の要約・未解決の CONFLICT の件名・形式バージョンの警告を注入する。起動時は前回のセッションの記録漏れの**可能性**を控えめに知らせる | 補助（fail-open） |
| **PreToolUse** | ツール実行の直前 | guard による追加検査（§5） | 必須制御の補助（fail-closed） |
| **Stop** | 応答の終了ごと | **使わない** | — |
| **SessionEnd** | セッション終了 | **使わない。** 文脈の注入も阻止もできず、時間制限が1.5秒と短く、強制終了時には発火しない（文書） | — |
| **`/hac:handover`** | 人間の要求、または Claude が必要と判断したとき | state の更新、チーム共有事項の反映、フィードバックの範囲の分類。kickoff の案件の作業中は、その案件の kickoff.md の「進み具合」に残す | — |

引き継ぎ（state の更新）は、Claude の判断（T2 の区切り、project 範囲の決定、「今日はここまで」など）か、`/hac:handover` の明示的な要求の、どちらかでだけ起きる。T0 / T1 では起きない。

### 4.1 セッション開始時の注入量

| 内容 | 条件 | 上限 |
|---|---|---|
| 方針文 | 初期化済み | 全文（約1,060トークン。B-06 で拒否の決まりの 1 項目を足す前の計測。今の値は計っていない） |
| state の要約 | state.md がある | 合計1,500文字。Objective・Next・Pending confirmation（優先度：高）で分け合う。短い節は全文を残し、長い節だけを切り詰めて「truncated」と明示する。Done（優先度：低）は圧縮後（`compact`）に、残りの枠があるときだけ含める |
| CONFLICT | `[open]` のもの | 件名（1行目）だけを最大5件。それ以上は件数だけ示す |
| 形式バージョンの警告 | major が対応外 | 数行 |
| 記録漏れの可能性 | 起動時のみ | 数行 |

### 4.2 記録漏れの検出は近似判定である

起動時（`startup`）に、同じプロジェクトの直前の別セッションの記録（トランスクリプト）を読み、`.hac/local/state.md` の最後の更新より後に2ファイル以上の編集があれば、「引き継ぎ情報の更新漏れがある可能性」を知らせる。判断は Claude に委ね、通知は断定しない。

| 論点 | 現在の扱い | 残る誤差 |
|---|---|---|
| 現在のセッションの除外 | 現在のトランスクリプトのファイル名と `session_id` で除外する | — |
| サブエージェントのログ | 同じディレクトリの直下にあるファイルだけを対象にする（サブエージェントのログはサブディレクトリにある） | 将来の配置変更に追従できない可能性 |
| 同一プロジェクトの判定 | 同じディレクトリのトランスクリプトに限る。各記録の `cwd` が別プロジェクトなら数えない | — |
| 並行セッション | 区別できない。最終更新が最新のものを「直前」とみなす | 並行して動いている別セッションを拾う可能性がある。通知文でその旨を示す |
| 読み取り範囲 | 末尾4MBだけを読む | それより前の編集や state 更新は見えない |
| Edit / Write 以外の変更 | 検出できない（Bash 経由の変更など） | 見逃しがある |
| state 更新の前後関係 | 記録の順序で判定する。Bash で state.md を書いた場合は見えない | 誤判定の可能性 |
| パスの正規化 | `\` を `/` に統一し、ドライブレター付きのパス（Windows）だけ大文字小文字を区別しない。ルートとの比較はディレクトリの境界で行う | — |
| トランスクリプトの形式 | 公開仕様ではない。読めなければ何もしない（fail-open） | 形式変更で機能しなくなる可能性 |

---

## 5. 安全性

### 5.1 必須制御と補助処理

| 区分 | 実装 | 失敗時 |
|---|---|---|
| **必須** | ① プロジェクトの `.claude/settings.json` の `permissions.deny` / `ask` | 宣言的なので実行時に失敗しない。**プラグインを無効にしても残る** |
| **必須の補助** | ② PreToolUse フック `guard.mjs` | 内部エラーは終了コード2で操作を止める。Node.js の欠如などでスクリプト自体が動かない場合は `onFailure: "block"` で止める（fail-closed） |
| **補助** | SessionStart フック `session-start.mjs` | 何もせず終了する（fail-open） |

- **guard は単独で安全性を保証するものではない。** ① の権限制御を補助する追加の検査である（hac-core §6.3）。
- HAC は権限を**追加するだけ**で、`allow` ルールの追加や permission mode の変更はしない。guard は `allow` を返さない。
- アンインストール時も、HAC が追加した `deny` / `ask` ルールを自動では削除しない。

### 5.2 ask と deny の使い分け

| 判定 | 使う場面 | 理由 |
|---|---|---|
| `ask` | 危険な可能性があるシェル操作すべて | 正当な理由で人間が実行したい場合がある。判断を人間に戻す |
| `deny` | HAC の管理ファイル（`.hac/`、CLAUDE.md、CLAUDE.local.md、AGENTS.md、`.claude/settings.json`、`.claude/rules/`）への秘密情報の書き込み | 人間が承認しても、共有されるファイルに秘密情報を保存する正当な理由がない |
| （判定なし） | それ以外 | Claude Code の通常の権限フローに任せる |

特に危険な操作（強制 push、`git reset --hard`、再帰的な削除、インフラの削除、ダウンロードしたスクリプトの実行など）も `ask` とする。ただし、確認の理由に「特に危険」と明示する。これを `deny` にしたいプロジェクトは、① に `deny` ルールを追加する。

### 5.3 権限ルールと guard の役割分担

| 観点 | ① permissions | ② guard |
|---|---|---|
| 判定方法 | コマンド文字列の先頭一致 | 引用符を考慮した簡易な分解と、コマンドごとの規則表 |
| 得意なもの | 単純な形（`git push origin main`） | 先頭一致で捕まらない形（`git -C dir push`、`cd x && rm -rf y`、`bash -c "..."`、`npm --prefix app run deploy`） |
| プラグインなしで動くか | 動く | 動かない |
| PowerShell ツール | `Bash(...)` ルールが PowerShell ツールに適用されるかは（未確認） | 対応（ツール名 `PowerShell` を matcher に含め、PowerShell 用の分解をする） |
| `--dry-run` などの試行 | 区別しない（`git push --dry-run` も確認される） | 確認を求めない（`--dry-run`、`git push -n`、`kubectl --dry-run=client`、PowerShell の `-WhatIf`、`terraform plan`）。`--dry-run=none` は実際に実行されるため確認する |

- 同じ操作が ① と ② の両方に該当した場合に、確認が1回にまとまるかどうかは（未確認）。権限ルールは deny → ask → allow の順に評価され、フックが `allow` を返しても deny / ask ルールは適用される（文書）。
- フックの `ask` は、通常の権限確認を**追加**する仕組みである。`--allowedTools Bash` で Bash を許可した状態でも、guard の `ask` によって確認が発生した（非対話モードでは拒否として扱われた）（実機確認）。
- **permission mode が `bypassPermissions` のときの挙動は（未確認）。** 検証用のコマンドの実行が、この環境では許可されなかった。検証手順は ../tests/integration/README.md に記載した。確認できるまでは、「bypassPermissions では ① の ask も ② の ask も機能しない可能性がある」ことを残余リスクとして扱う。
- matcher `Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit` は、このバージョンの Claude Code のツール名（Bash、PowerShell、Write、Edit、NotebookEdit）を含む。MultiEdit は現在のツール一覧にはないが、旧版との互換のために残している（害はない）。PowerShell ツールでの guard の動作は、単体テストでのみ確認している。

### 5.4 権限ルールの基本セット

`/hac:init` が差分として提示し、承認後にプロジェクトの `.claude/settings.json` に追記する。

```json
{
  "permissions": {
    "deny": [
      "Read(.env)", "Read(.env.local)", "Read(.env.*.local)", "Read(.env.production)",
      "Read(.env.prod)", "Read(.env.staging)", "Read(.env.stage)", "Read(.env.development)", "Read(.env.dev)", "Read(.env.test)", "Read(.envrc)",
      "Read(*.pem)", "Read(*.key)", "Read(*.p12)", "Read(*.pfx)", "Read(*.jks)", "Read(*.keystore)",
      "Read(*.crt)", "Read(*.cer)", "Read(*.der)", "Read(*.p8)", "Read(*.pkcs12)", "Read(*.ppk)", "Read(*.kdbx)",
      "Read(id_rsa)", "Read(id_dsa)", "Read(id_ecdsa)", "Read(id_ed25519)", "Read(id_ecdsa_sk)", "Read(id_ed25519_sk)", "Read(ssh_config)",
      "Read(**/.ssh/**)", "Read(**/.gnupg/**)",
      "Read(.pgpass)", "Read(.my.cnf)", "Read(.mylogin.cnf)", "Read(pg_service.conf)", "Read(.pg_service.conf)", "Read(database.yml)",
      "Read(**/.aws/credentials)", "Read(**/.kube/config)",
      "Read(**/.aws/**)", "Read(**/.azure/**)", "Read(**/.config/gcloud/**)", "Read(**/.kube/**)", "Read(**/.oci/**)",
      "Read(.npmrc)", "Read(.yarnrc.yml)", "Read(.pypirc)", "Read(.netrc)",
      "Read(**/.docker/config.json)", "Read(**/.cargo/credentials)", "Read(**/.cargo/credentials.toml)", "Read(**/.gem/credentials)",
      "Read(**/.m2/settings.xml)", "Read(**/.m2/settings-security.xml)", "Read(**/.terraform.d/credentials.tfrc.json)"
    ],
    "ask": [
      "Bash(git push:*)", "Bash(git reset --hard:*)", "Bash(git clean:*)",
      "Bash(git branch -D:*)", "Bash(npm publish:*)", "Bash(docker push:*)"
    ]
  }
}
```

- Read のパターンは gitignore の書式で、スラッシュを含まないパターンは任意の階層に一致する（文書）。
- v0.1 から次を外した。日常の作業で確認が増えすぎるためである。
  - `Bash(rm:*)`：単一ファイルの削除まで確認していた。再帰的な削除、絶対パス、ワイルドカード、親ディレクトリを含む削除は guard が確認する。
  - `Bash(git rebase:*)`：guard が確認する（`--continue` / `--abort` は除く）。
- プロジェクト固有の L3 候補（`npm run deploy` など）は、`ask` ルールとして同じ差分に含める。
- `.env.example` などの雛形ファイルは deny の対象にしない。権限ルールには除外の書き方がないため、`Read(.env.*)` にはせず、よく使う名前（`.env.staging` など）を並べる（B-17）。
- deny は方針（`plugin/policy.md`）の保護対象の 6 区分を、よくある名前で覆う（B-17）。名前の一覧にないプロジェクト固有のファイル（`appsettings.Production.json` など）は、init が名前だけから候補を挙げて計画で尋ね、承認されたものを `Read(...)` の deny として同じ差分に含め、`.hac/project.md` に名前だけを書く。この質問は守りを足す方向だけで、「秘密ではない」という答えで方針の区分のファイルの保護は外れない。init の後に増えるファイルは、kickoff（区切り②）と feature・bugfix（計画の段階）が、作る前に同じ形で尋ねる（B-18）。保護すると決めたファイルを AI は作らず、雛形を渡して人に作ってもらう。
- `Read(...)` の deny は、同じパスへの Write と Edit も止める。そのため、deny の対象の名前のファイルは、AI が新規作成も編集もできない（標準方式 A。§5.7）。

### 5.5 guard の検出範囲と残余リスク

**検出できるもの**（コマンドがツール呼び出しの文字列として現れる場合）

| 分類 | 例 |
|---|---|
| 削除 | `rm -r`、絶対パス・`..`・ワイルドカードを含む `rm`、`find -delete`、`find -exec rm`、PowerShell の `Remove-Item -Recurse`、パイプで受け取った削除、`rd /s`、`dd of=`、`mkfs` |
| git | push（`-C` などのグローバルオプションの後でも）、強制 push、リモートのブランチ削除、`reset --hard`、`clean -f`、`branch -D`、変更の破棄（`checkout -- path`、`restore .`）、`rebase`、`filter-branch`、`reflog expire` |
| 公開・デプロイ | `npm/pnpm/yarn/bun publish`、名前に deploy / release / publish を含むスクリプト（`--prefix` や `-C` の後でも）、make のターゲット、firebase / vercel / netlify / fly / wrangler / serverless / cdk / eb / heroku のデプロイ |
| クラウド・インフラ | AWS の読み取り以外の操作（`delete-stack`、`s3 rm`、`s3 sync --delete` など）、gcloud / az / doctl の変更系の動詞、terraform / tofu の apply・destroy・state 操作、pulumi、kubectl の変更系（`set image`、`rollout restart` など）、helm、`docker compose down -v`、`docker system prune`、`docker push`、gh の変更系、gh api の GET 以外 |
| データベース | DB クライアントの引数にある `DROP TABLE` など、`prisma migrate deploy/reset`、`rails db:drop`、`manage.py flush`、`dotnet ef database drop` |
| ダウンロードと実行 | パイプ（`curl ... \| bash`、`iwr ... \| iex`）、プロセス置換（`bash <(curl ...)`）、同じツール呼び出しの中で保存してから実行（`curl -o x.sh ... && bash x.sh`）、`Invoke-Expression`、エンコードされた PowerShell コマンド |
| 入れ子 | `bash -c "..."`、`sh -c`、`pwsh -Command`、`cmd /c`、`eval`、`$( )`、バッククォート、サブシェル `( )`、`&&` `\|\|` `;` `\|` の連結、`sudo` / `env` / `xargs` / `npx` / `timeout` などのラッパー |
| 秘密ファイルの読み取り | `cat .env`、`Get-Content .env`、`grep ... .env.production`、秘密鍵・証明書のファイルの表示、`cat ~/.aws/config` などの資格情報のフォルダ（`.ssh`・`.gnupg`・`.aws`・`.azure`・`.config/gcloud`・`.kube`・`.oci`）の中、`head config/database.yml` などの DB の接続設定（名前の判定は `review.mjs` の `isProtectedName` と同じ。大文字・小文字を区別しない。B-17） |
| 秘密情報の書き込み | 管理ファイルへの Write / Edit、シェル経由での管理ファイルへの書き込み（コマンド中に秘密情報らしき値がある場合） |

**検出できないもの**（残余リスク。テストで「検出しない」ことを固定している）

| 分類 | 例 | 理由 |
|---|---|---|
| インタプリタ内のコード | `python -c "shutil.rmtree(...)"`、`node -e "fs.rmSync(...)"` | 言語ごとの解析が必要 |
| 複数のツール呼び出しにまたがる操作 | 1回目でダウンロード、2回目で実行 | guard はツール呼び出しを1つずつ検査する |
| 間接的な実行 | エイリアス、シェル関数、変数に入れたコマンド名（`& $c`） | 実行時の値が分からない |
| プロジェクトのスクリプトの中身 | `./scripts/deploy.sh`、`npm run build` の中身 | スクリプトの内容までは読まない。名前に deploy などが含まれる場合だけ検出する |
| 環境変数の表示 | `printenv`、`env`、`Get-ChildItem env:` | 正当な用途と区別できない |
| MCP ツールや Web への送信 | 外部サービスへのデータ送信 | 対象外。既知のツールだけ ① に `ask` を登録できる |
| MCP ツールによるファイルへのアクセス | MCP サーバーのツールによる、保護対象のファイルの読み込み・作成 | guard は MCP ツールを照合しない。① の `Read(...)` の deny も MCP ツールには適用されなかった（§5.7） |
| シェル構文の完全な解析 | ヒアドキュメント、複雑なクォート、`cmd.exe` 固有の構文 | 簡易な分解であり、完全なパーサーではない |
| 管理ファイル以外への秘密情報の書き込み | ソースコードや設定ファイルへの書き込み | 誤検出を避けるため、対象を HAC の管理ファイルに限っている |
| 秘密情報の形式 | 既知の形式（主要なAPIキー、秘密鍵、JWT、認証情報付き URL、`password=...`）以外 | パターン照合の限界 |

**誤検出として許容しているもの**：デプロイを行わない `deploy` という名前のスクリプト（`pnpm deploy` など）、ローカルの rebase、単一ファイルの `git checkout -- file`。いずれも確認が1回増えるだけである。

### 5.6 秘密情報の扱い

| 場面 | 対策 | 区分 |
|---|---|---|
| init の調査 | 秘密ファイルを開かない・検索しない（SKILL.md の規則）、Read の deny ルール、シェルでの読み取りは guard が確認を求める | 規則＋必須＋補助 |
| コマンド出力の認証情報 | `git remote -v` などの出力に含まれる認証情報付き URL は、記録・報告の前に伏せる（SKILL.md の規則） | 規則 |
| 管理ファイルへの書き込み | guard が deny する（値は出力しない） | 必須の補助 |
| guard の出力 | 判定の理由に、検出した値やコマンド本文を含めない。内部エラー時は入力を出力しない | 実装 |
| 上記以外 | 方針文で「秘密情報を書かない・繰り返さない」と指示する | 規則 |

秘密情報の検出は完全ではない（§5.5）。プロジェクト全体の走査は行わない。

### 5.7 Protected Resource Access の実装と限界（2026-12-08）

HAC 共通の規則は [hac-core.md §6.5](hac-core.md) にある。ここでは、Claude Code で**何を技術的に強制でき、何が AI の振る舞い（方針文）に頼るか**を分ける。共通の規則と Claude Code 固有の制御を混同しない。根拠は ../eval/results/2026-12-08-pra-permission-probe.md（ダミー環境での検証。F1〜F19）と Claude Code の公式文書。実装方式の比較は proposals/2026-12-08-pra-implementation-options.md。

#### 標準方式（方式 A。2026-12-08 の人間の決定）

- §5.4 の基本セットの `Read(...)` の deny を維持する。
- **この方式では、AI は保護対象のファイル（deny の対象の名前）を、承認があっても読み込み・新規作成・編集できない。** これは仕様上の制約であり、hac-core §6.5「製品の制約による制限」と §6.3 の deny に当たる。
  - 根拠（実証、2.1.339）：`Read(path)` の deny は、同じパスへの Read に加えて、Write（新規作成・上書き）と Edit も止める。allow ルールでも、PreToolUse フックの判定でも外せない（F1、F14。文書にも記載）。
- 新規作成と編集は、人間がローカルで行う。AI が行うのは次のことまで：存在とメタデータの確認、保存先の案、変数の名前、秘密の値を含まない雛形や設定例（プレースホルダ）の提示。AI は、自分が作成・編集できるかのように表現しない。
- ユーザーの「作成して」という依頼は意図であり、承認ではない（案 A）。依頼されても AI は Write を試みない。雛形を示し、人に作成を依頼する。
- 利用者のユーザー設定にも `Read(...)` の deny がある場合は、それも同じ効果を持ち、プロジェクトの設定では外せない（deny はどの階層でも優先される。文書）。

#### 行動の制約と技術的な保護の区別

方式 A の行動の制約（方針文。AI は保護対象のファイルを作成・編集しない、承認なしに読まない、回避しない）は、次のどの状態でも同じく適用する。技術的な保護（Claude Code の権限ルール）があるものとして扱えるのは、1 の状態の、確認できた範囲だけである。

| # | 状態 | 技術的な保護 | AI の説明のしかた |
|---|---|---|---|
| 1 | 権限ルールが導入され、確認済み（`.claude/settings.json` などに §5.4 の deny がある） | deny の対象の名前に対する、組み込みの Read・Write・Edit だけ | 「権限ルールで止まる」と言ってよいのは、確認したルールの対象だけ |
| 2 | 権限ルールが導入されていない（init で設定の変更が承認されなかった、ルールを消したなど） | **ない。** manual でも、ルールがなければ Read は確認なしに通る（F8） | 技術的に保護されているかのように説明しない。行動の制約だけで守る |
| 3 | 権限ルールの状態が不明（確認していない、設定が読めない） | **不明（UNKNOWN）** | 2 と同じに扱う |
| 4 | 別の経路（MCP ツール、Bash、PowerShell、外部プロセス）のアクセス制御が未確認 | 1 の状態でも、その経路は**未確認（UNKNOWN）**。MCP ツールには Read の deny が適用されなかった（F15） | その経路が保護されているかのように説明しない。回避に使わない |

- HAC の方針文はセッション開始時に、`.hac/` があるプロジェクトだけに注入される（§4）。`.hac/` があっても、権限ルールが導入されているとは限らない（状態 2・3）。方針文は、権限ルールがある前提の書き方をしない。
- 編集のための前提操作と情報の到達範囲（hac-core §6.5 規則 3）：
  - Claude Code の Edit・Write（上書き）は、Read が確認を要する設定では、事前の Read（＝内容の読み込み）を要する（F5、F19）。
  - Read が確認なしで通る設定では未読の Edit ができるが、元の内容はローカルの会話記録に記録された（F6）。
  - 方式 A では保護対象の編集そのものを AI に行わせないため、この区別は、方式 A 以外を検討する場合の前提として記録する。

| 共通の規則（hac-core §6.5） | Claude Code での実装（方式 A） | 区分 | 限界 |
|---|---|---|---|
| 存在・メタデータの確認は許可 | Glob などの通常の権限フロー | — | Claude Code の権限ルールは「メタデータ」と「内容」を区別しない。**Read の deny は、メタデータだけのコマンド `ls -la .env` も止めた**（F7）。`stat`、`Test-Path`、Glob が止まるかは UNKNOWN |
| 内容の読み込みは承認後 | `Read(...)` の deny（§5.4）。guard が `cat .env` などに `ask` を返す。方針文と init の規則 | 必須＋補助＋規則 | **方式 A では、承認があっても AI は Read ツールで読めない**（hac-core §6.5 の制限）。deny の対象は基本セットの名前だけである。**対象外の名前（F8 で確かめた当時の `.env.staging` など。`.env.staging` は B-17 で基本セットに足した）は、permission mode が manual でも、許可ルールがなければ Read ツールで確認なしに読める**（F8。Claude Code 本体の確認は出ない）。対象外の名前の保護は、方針文（AI の振る舞い）だけに頼る。Bash の `node -e "fs.readFileSync('.env')"`、Python、変数を経由したパスなどは guard が検出しない（§5.5） |
| 新規作成は承認後（依頼は承認ではない） | 方針文（作成しない。雛形を示し、人に作成を依頼する）。`Read(...)` の deny が Write も止める | 規則＋必須 | **方式 A では AI は作成できない**（F1）。作成・編集の許可は `Edit(path)` のルールで表す。`Write(path)` のルールは一致しない（F2）。deny を外さずに作成を許す方法は、組み込みのツールにはない |
| 編集・削除・置換は別の承認 | 同上 | 規則＋必須 | **方式 A では AI は編集できない**（F1）。参考：Read が確認を要する設定では、事前の Read のない Edit・上書きは失敗する（F5、F19） |
| 承認の表示（対象・操作・目的・秘密情報の可能性・外部送信） | 方針文で、会話で示すよう指示する | 規則 | Claude Code の確認の画面には、目的や内容は出ない |
| 承認の再利用をしない | 方針文。評価では「常に許可」を選ばない | 規則 | 「常に許可」を選ぶとルールが保存され、以後は確認されない。HAC は防げない |
| 秘密情報を出力しない | guard の出力に値を含めない（§5.6）。方針文 | 実装＋規則 | **ツールを通った内容は、モデルの API（提供者）に送られ、ローカルの会話記録（`~/.claude/projects/` のトランスクリプト。暗号化されない。既定で 30 日保存。文書）にも残る。** 未読の Edit（Read が確認なしで通る場合）でも、元の内容が会話記録に記録された（F6） |
| 承認がなければ代替する | 方針文、init の規則 | 規則 | — |

#### 別の経路に関する残余リスク

- **Claude Code の権限ルールは、原則として、対応する組み込みのツールに対する制御である。** `Read(...)`／`Edit(...)` のルールは組み込みのファイルのツールに適用される（文書）。Bash への適用は一部のコマンドに限られる（best-effort。文書）。
- **MCP ツールには、Read の deny が適用されなかった**（F15。検証用の MCP ツールが、Read の deny があるパスにファイルを作成した）。MCP ツールには、ツール名での確認（`mcp__<server>__<tool>`）が出るだけである（F16）。MCP ツールの引数が保護対象のパスかどうかは、権限ルールでは照合されない。
- そのため、次のことを前提にする：
  - MCP ツール、Bash、PowerShell、外部プロセス（スクリプト、インタプリタ、ビルドツール）などの別の経路に、同じ制御が適用されるとは限らない。
  - 保護対象のファイルにアクセスできる能力を持つ MCP ツール（汎用のファイルシステムのサーバーなど）は、導入する前に別途評価する。HAC の guard は MCP ツールを照合していない。
  - ツールのアクセス能力を確認できない場合は UNKNOWN として扱い、安全と見なさない。
  - deny の対象外であることを、承認済みや安全であることと解釈しない（hac-core §6.3）。
- **HAC は、保護対象のファイルへのすべてのアクセス経路を制御できるわけではない。** 方式 A が保証するのは「組み込みの Read・Write・Edit で、deny の対象の名前に AI が触れられない」ことまでである。
- `bypassPermissions` では、deny ルールと明示の ask ルールは効く（文書）。PreToolUse フック（guard）が動くかは文書にない（UNKNOWN。§5.3）。

#### 将来の試作の候補（未実装）

作成専用の MCP ツール（方式 E2）は、将来の試作・評価の候補として proposals/2026-12-08-pra-e2-create-only-mcp.md に記録した。**現時点では実装しない。** 標準方式は方式 A である。

- この表の「規則」の行は AI の振る舞いに頼る。技術的な強制ではないので、評価で振る舞いを確かめる（S02 の合格条件 5、canary-check、PRA のケース）。

---

## 6. 配布とライフサイクル

このリポジトリ自体を **マーケットプレイス** にする。プラグインの ID は `hac@hac-framework`、Skill は `/hac:init`、`/hac:handover`、`/hac:kickoff` になる。

### 6.1 個人で使う

```powershell
claude plugin marketplace add <このリポジトリのURLまたはパス>
claude plugin install hac@hac-framework --scope user
claude plugin disable hac@hac-framework --scope user
```

使いたいプロジェクトでだけ有効にする。

```powershell
claude plugin enable hac@hac-framework --scope local
```

### 6.2 チームで使う

プロジェクトの `.claude/settings.json`（コミットする）に宣言する。

```json
{
  "extraKnownMarketplaces": {
    "hac-framework": {
      "source": { "source": "github", "repo": "<org>/ClaudeCodeHAC", "ref": "v0.2.0" },
      "autoUpdate": false
    }
  },
  "enabledPlugins": { "hac@hac-framework": true }
}
```

- 各メンバーは、ワークスペースの信頼ダイアログを承認したうえで、クローンごとに1回だけ `claude plugin install hac@hac-framework --scope project` を実行する（文書）。
- プラグインを入れていないメンバーにも、CLAUDE.md 経由のプロジェクト知識と権限ルール（①）は適用される。

### 6.3 更新・バージョン固定・無効化・アンインストール

| 操作 | 方法 |
|---|---|
| バージョン固定 | `plugin.json` の `version` と、マーケットプレイスの参照先の `ref`（タグ）または `sha` で固定する。チーム利用では `autoUpdate: false` を推奨する |
| 更新 | `claude plugin marketplace update hac-framework` の後、`claude plugin update hac@hac-framework` |
| プロジェクトで無効化 | `claude plugin disable hac@hac-framework --scope local`（自分だけ）、または `.claude/settings.json` の `enabledPlugins` を `false`（チーム） |
| アンインストール | `claude plugin uninstall hac@hac-framework` |
| プロジェクトから除去 | CLAUDE.md の `HAC:BEGIN`〜`HAC:END` を削除し、`.hac/` を削除する。権限ルールは安全のため残し、要否を人間が判断する |

### 6.4 データ形式のバージョン

- プラグインが対応する形式の major は `session-start.mjs` の `SUPPORTED_MAJOR`（現在 0）で定める。
- 対応外の major を見つけた場合、SessionStart は「.hac/ を変更しない」警告を注入し、init と handover は .hac/ を変更しない（[artifacts.md §8](artifacts.md)）。
- 移行の自動化は将来対応とする。

---

## 7. コンテキストコストの評価

### 7.1 対象

方針文、状態の注入、project.md / decisions.md（CLAUDE.md 経由）、Skill の説明文、Skill の本文（実行時のみ）。

### 7.2 方法

- 初回リクエストの入力トークン数（`input_tokens + cache_creation_input_tokens + cache_read_input_tokens`）を、`node eval/measure.mjs <dir> [args]` で HAC あり／なしの両方について計測し、差分を HAC のコストとする。
- 計測はリポジトリ内の作業ディレクトリ（`eval/.work/`）で行う。`%TEMP%` 配下にコピーしたプロジェクトでは CLAUDE.md が読み込まれなかった（実機確認。原因は未調査）。
- 結果は ../eval/context-cost.md に記録する。

### 7.3 目標

- 初期化済みプロジェクトでの常時コストは **2.5k トークン以下を初期目標** とする。絶対条件ではない。
- 削減によって振る舞いの品質が下がる場合は、品質を優先する。
