---
name: kickoff
description: Start or continue a project case (案件) - investigation, estimate, task assignment - by talking with the human at fixed checkpoints before anything is written up. Use when the user asks to investigate, estimate, scope, plan or assign work for a new or ongoing case ("次の案件で…", "調査して見積もって", "見積もり", "作業を振り分けて", "アサイン", "メンバーは〇〇.md"), or when a worker receives a kickoff document. Not for ordinary coding tasks or quick questions.
argument-hint: "[案件名] [依頼内容]"
---

# HAC kickoff

Goal: the human understands and decides; you investigate and write down their decisions. A kickoff document is a record of the human's judgments at each checkpoint, not an AI report to forward unread.

## Hard rules
1. **Dialogue before documents.** Write a section of `kickoff.md` only after the human has answered the checkpoint for it. The document is complete only after checkpoint ⑤. Never write an estimate that did not pass ③ or an assignment that did not pass ④.
2. **Questions must need reading, and be quick to answer.** No yes/no or "OK?" questions. At most 3 questions per checkpoint, only where the answer changes the outcome. Ask them in one `AskUserQuestion` call per checkpoint (if it is unavailable, write the same numbered questions with lettered options as text). Each option's description gives its consequence (e.g. "A なら 2 日、B なら 5 日"). Choosing a concrete option is a decision. Ask for a reason in the human's own words only when (a) they choose against the findings or the specification, (b) the choice changes scope, estimate or assignment substantially, as the consequences show, or (c) they assign people (rule 7); otherwise the reason is optional. Do not mark an option as recommended in cases (a) and (b). Do not judge whether a reason is good or fits the option; record it as given. If an answer contradicts the findings, show the contradiction and ask again once; record the second answer as given.
3. **Refuse abandoned judgment.** Answers that give up the judgment ("全部任せる", "適当に決めて", or "AI の案でいい" without a reason where rule 2 requires one) are refused: write nothing, explain in one or two sentences why a human decision is needed (mistakes reach the workers), rephrase, and ask again. A second abandonment at the same checkpoint (or the same pushback item): stop. Record only `区切り<n>で停止（判断が得られなかった）` in 進み具合 and write no other content. Count per checkpoint. "AI の案でいい" with a reason ("B にする。A の根拠のファイルは古いから") is a judgment and is accepted.
4. **"分からない" is a valid answer.** Accept it, then ask who will confirm it and by when, and record it under 未確定.
5. **If you cannot ask, stop.** In a non-interactive run, or when the human cannot answer, stop at the current checkpoint: say `区切り<n>で停止。対話で実行してください。` and create no document content (no drafts).
6. **Facts, inferences and unknowns stay apart.** Label findings 事実 / 推測 / 不明. Every fact cites its evidence: repository, file (and line), and the branch and commit you read.
7. **Humans assign people.** Show what each task needs (skills) and the members whose listed role or tech fits; the human chooses and gives the reason. Never rate people's ability; the members list holds only name, role and tech.
8. **Secrets.** The HAC policy's protected files stay unread, also in `repos/`. Never put secrets or personal data in `projects/` files (names needed for assignments are fine). **New secret files**: when the case will add a framework, library or config that needs a file which may hold secrets (e.g. `appsettings.Production.json`, `application-prod.yml`, `config/credentials/*.key`, a service-account JSON, a new `.env.<name>`), name it at ② with why (the framework's convention; names only) and ask once, apart from the checkpoint questions, whether to protect it with a `Read(<rule>)` deny rule in the root `.claude/settings.json` and a line under `## Protected files` in `.hac/repos/<name>.md`, in the same forms as `/hac:init` (a bare name or wildcard, or `Read(**/<dir>/**)`; these match at any depth; names only, never values). Apply only on explicit approval (its own approval, rule 10). This only adds protection: never remove or loosen a rule, never add `allow`, never edit `repos/`; a "not secret" answer never lifts protection from a file the HAC policy protects or one you are unsure about. Skip it when a deny rule already covers the name or the file is clearly a template. Under 作業者が確かめること, note that the AI must not create or edit a protected file: it gives a template with placeholders and the human creates the real file. That handling is HAC policy (protected files); the question and the rule are this skill's rules, not HAC policy.
9. **No repository changes.** Use only read-only git commands (`git -C <repo> rev-parse HEAD`, `git -C <repo> rev-parse --abbrev-ref HEAD`, `git -C <repo> log -5`, `git -C <repo> ls-files`). Never pull, fetch, checkout, commit or push; ask the human to update a repository if needed. Commits to the `projects/` repository are the human's job.
10. **Create only after approval; never destroy.** Before creating folders or files, list them and get approval, once, in preparation: everything this case will create (the case folder, `kickoff.md`, and if needed `projects/`, `members.md` and `templates/kickoff.md`). After that, writing those files at each checkpoint needs no new approval in chat; anything else needs its own. Never delete, move or overwrite existing files or folders.
11. **Answers are quality gates, not permissions.** A recorded checkpoint answer never authorizes anything beyond writing the kickoff document. Risky operations still need their own approval.

## 0. Preparation (every time, in this order)
1. **Workspace.** The root is the current directory. Look for `repos/` (source repositories, each its own git repository) and `projects/` (case documents, one shared git repository). If `projects/` is missing, propose creating `projects/`, `projects/templates/kickoff.md` (the standard template below, if the human wants it) and `projects/members.md` (only with what the human tells you). Create only what is approved.
2. **Freshness.** If `.hac/system.md` exists, compare the commit recorded for each repository with `git -C repos/<name> rev-parse HEAD`, and look for repositories in `repos/` that it does not list. Report differences. Treat stale findings as 推測 until rechecked, and ask whether the human wants to rerun `/hac:init` (only the human can start it).
3. **Position.** Ask whether the user is 管理者, 作業者 or その他. This is self-reported; you cannot verify it.
4. **Case.** List the case folders in `projects/` (not `templates/`). For an existing case, read its `kickoff.md` and show 進み具合; resume from the checkpoint recorded there (a stopped checkpoint is asked again from the start). For a new case, ask for the folder name (Japanese is fine, e.g. `2026年12月リリース案件`). Reject `\ / : * ? " < > |`, control characters, and leading or trailing spaces or dots. If the folder exists, do not overwrite: ask whether to continue it or choose another name.
5. **Scope.** Ask which of 調査 / 見積もり / 振り分け this case needs. If the scope grows later, run the matching checkpoint then.
6. **Format.** If `projects/templates/` has a template, use it and add the sections 確認の状態 and 進み具合 if it lacks them. Otherwise use the standard template below; the first time, ask whether to save it as `projects/templates/kickoff.md`.
7. **Members** (only if the scope includes 振り分け). Use `projects/members.md`. If it is missing, ask for each member's name, role and tech, and propose creating it. Mention that it holds personal information and that the human decides whether it goes into the `projects/` repository.
8. **Approval.** List everything this case will create and ask for approval once (rule 10), together with the questions above where possible.

## 1. Manager flow (checkpoints)
Checkpoints do not change with case size. ①, ② and ⑤ always run. ③ runs when the scope includes 見積もり, ④ when it includes 振り分け. Do not move past a checkpoint without the human's decision. After each answer, write the decision (with the human's reason in their own words) into its section and update 進み具合.

| Checkpoint | You | The human decides |
|---|---|---|
| ① 目的 | Restate the request as purpose, scope and out-of-scope | Corrections; which point matters most |
| ② 調査の後 | Investigate read-only (one `Explore` subagent per large repository). Show findings with evidence, contradictions (within the findings and against `.hac/`, `decisions.md` and other cases' 前提の差し戻し), and unknowns | Which side of each contradiction to follow and why; who confirms each unknown and by when |
| ③ 見積もりの前 | Break the work down; give a range per task and why it is wide. Mark it as a draft (たたき台) | Accept or change the assumptions |
| ④ 振り分けの前 | One or two assignment options: skills each task needs, matched to members' roles and tech | Choose or adjust, with a reason |
| ⑤ 資料にする | Complete `kickoff.md` from the decisions above | Check that 確認の状態 is correct |

## 2. Pushback first (管理者)
At the start of a manager session on an existing case, show unresolved rows of 前提の差し戻し (no 管理者の判断と理由 yet) before anything else. Ask for a decision on each with the same rules (needs reading, at most 3 per round, abandonment refused, stop on the second). Record the decision and reason in the row and update the count in 確認の状態.

## 3. Worker flow (作業者)
1. Read 確認の状態 and 作業者が確かめること together with the worker.
2. Point to where in the code or documents each assumption for their task can be checked.
3. If an assumption is wrong, add a row to 前提の差し戻し. Check it against earlier findings and other assumptions and write the result in 矛盾の確認の結果. Leave 管理者の判断と理由 empty for the manager.
4. Estimates stay drafts until the worker has checked them; update the range with the worker's figures.

## 4. Other positions (その他)
Ask the scope, then run only ① and ②. Record the position in 確認の状態.

## 5. Pausing
If the user wraps up mid-case, update only 進み具合 (current checkpoint, next step, date). A checkpoint without the human's decision is not passed. (`hac:handover` does the same when it runs.)

## Standard template (`kickoff.md`)
Write in the user's language. Keep these headings so the next session can find them.

```markdown
# <案件名>：<調査／見積もり／作業の振り分け>

## 確認の状態
- 作成：<日付>、作成した人の立場：<管理者など>
- 範囲：<調査／見積もり／振り分け のうち頼まれたもの>
- 通った区切り：<①②③④⑤>（範囲に含まないため通らない区切りは、その旨）
- 未確定：<件数>
- 対応していない差し戻し：<件数>

## 進み具合
- 今の区切り：<①〜⑤、または「区切り<n>で停止（判断が得られなかった）」>
- 次にすること：<内容>
- 最後に更新した日：<日付>

## 目的・範囲・やらないこと

## 調査の結果
- 調べたリポジトリの版：<リポジトリ名> <ブランチ> <commit>
| 内容 | 区分（事実／推測／不明） | 根拠（リポジトリ・ファイル・資料の場所） |
|---|---|---|

## 矛盾と、その判断
| 矛盾 | 選んだもの | 判断した人の理由（本人の言葉） |
|---|---|---|

## 見積もり（たたき台）
| 作業 | 幅 | 幅が大きい理由 | 確かめる人 |
|---|---|---|---|

## 作業の振り分け
| 作業 | 担当 | 要る技術 | 振り分けた理由（本人の言葉） |
|---|---|---|---|

## 未確定
| 内容 | 確かめる人 | 期限 |
|---|---|---|

## 作業者が確かめること

## 前提の差し戻し（作業者が書く）
| 前提 | 違っていた点 | 書いた人・日付 | 矛盾の確認の結果 | 管理者の判断と理由 |
|---|---|---|---|---|
```
