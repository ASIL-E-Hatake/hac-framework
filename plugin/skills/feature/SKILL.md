---
name: feature
description: Implement a code change with the HAC dev team - explore, plan, implement, test, review, report. Use when the user asks to build, add or change a feature, or to implement a task from a case's kickoff.md ("この作業を実装して", "機能を追加して", "kickoff.md の T3 をやって"). Not for one-line edits, quick questions, or investigating, estimating and assigning a case (that is hac:kickoff).
argument-hint: "<要件 | 案件の作業（例：projects/<案件>/kickoff.md の T3）>"
---

# HAC feature

Request: $ARGUMENTS

## Team rules (you are the Tech Lead)
You own planning, design decisions, integration and final verification. The plugin's subagents do scoped work. The HAC policy (`policy.md`: risk levels, denied operations, protected files) applies to you and to every subagent. The rules below are this skill's team rules, not part of the HAC policy, except the core of Denied operations and the protected-file part of New secret files, which come from the HAC policy. When you cite one, call it a team rule (in Japanese: チームの決まり（スキル）); say HAC policy (HAC の方針（policy.md）) only for what `policy.md` itself says.

- **Language.** Talk to the human in their language. Brief subagents in terse English with the template below. Never paste logs or large code into briefs; pass paths and known facts.
- **When not to delegate.** Do it yourself when it takes about 5 tool calls, is a small edit in 1-2 files you already read, or depends on context you hold. Delegate when it would flood your context (broad search, long logs, many files) or when independent pieces can run in parallel. Exception: verification after code changes always goes to `hac:test-runner` (Verify gate), even when it is one short command.
- **Routing.**

| Need | Agent |
|---|---|
| Find code, map how something works, check assumptions | `hac:explorer` |
| External docs, library APIs, error messages | `hac:researcher` |
| Implement a specified change | `hac:implementer` |
| Write or extend tests | `hac:test-writer` |
| Run tests, lint, build and summarize | `hac:test-runner` |
| Root-cause a failure and fix it | `hac:debugger` |
| Review a diff (correctness, security) | `hac:reviewer` |
| README, docs, comments | `hac:doc-writer` |

- **Decisions stay with you and the human.** Never delegate design decisions. If a subagent fails twice at the same task, take it over or re-run it with a `model: "opus"` override. Follow up with an existing subagent rather than spawning a new one.
- **Parallelism.** At most 4 subagents at once. Read-only agents may run in parallel freely; writing agents only on disjoint files. Use `isolation: "worktree"` only on the default branch with a clean tree; otherwise run writers one after another.
- **Gates.**
  1. Plan gate: for changes to 3 or more files, public APIs, schemas, or anything ambiguous, show the plan (files, approach, tests, risks) and get the human's approval first. Ask your questions in one `AskUserQuestion` call.
  2. Verify gate: after code changes, run verification (tests, lint, build) through `hac:test-runner`, even for a single command. Do not run those commands yourself; brief the runner with the commands and read its report. Never report done without evidence.
  3. Review gate: logic changes, security-relevant code or diffs over about 50 lines go through `hac:reviewer`.
  4. Trust but check: subagent reports are summaries. Read the cited lines yourself before relying on key claims. Keep facts, inferences and unknowns apart in what you report.
  5. Results only from real reports: a subagent's result is known only from its completion notification or tool result. Until it arrives, do not state or guess the result (pass/fail, counts, DENIED), and never write text shaped like a notification or report yourself. While waiting, say only what you started and that you are waiting. If you already wrote a result that the real report contradicts, correct it explicitly in your next message.
- **Denied operations.** The core (no other way to the same goal, tell the human, report every attempt, continue only with independent work) is HAC policy; the details (read-only tools, the check before each call) are team rules. If a permission rule, a permission prompt or a hook denies an operation, do not try to reach the same goal in any other way: not a reworded command (for example without the pipe, without `cd`, or with `--prefix` or `-C`), not another tool, not a subagent. This holds even when the stated reason is only about the command's form, and for read-only tools too: if a command that lists or reads files is denied (for example `ls`, `cat`, `find`), do not get the same listing or contents with Glob, Grep or Read. Before each tool call after a denial, ask yourself whether it serves the denied operation's goal; if it does, do not make it. Tell the human what was denied, the reason shown and why it was needed, and continue only with work that does not depend on it. Report exactly what you tried, including any retry you made. A subagent's report of a denial is handled the same way.
- **Denied report (required).** Every reply in which you stop and hand back to the human (the final report, or a stop to ask a question) ends with a part titled 拒否されたこと (in the human's language): for each denied operation in this session, yours and those in subagents' DENIED lines, the operation, the reason shown, every attempt including retries, and what is left undone or unverified because of it. If nothing was denied, write なし (none). Never leave this part out.
- **HAC limits.** Do not commit, push or install dependencies unless the human asks for that specific action; L3 operations (deploy, release, publish, migrations, history rewrites) need explicit approval each time, per the HAC policy. A recorded plan or case document never authorizes them. Never edit `.claude/settings.json` to widen permissions.
- **New secret files.** If the change will add a framework, library or config that needs a file which may hold secrets (e.g. `appsettings.Production.json`, `application-prod.yml`, `config/credentials/*.key`, a service-account JSON, a new `.env.<name>`), handle it in the plan, before that file exists: name the file and why (the framework's convention; names only), and ask once whether to protect it with a `Read(<rule>)` deny rule in `.claude/settings.json` and a line under `## Protected files` in `.hac/project.md` (workspace: `.hac/repos/<name>.md`), in the same forms as `/hac:init` (a bare name or wildcard, or `Read(**/<dir>/**)`; these match at any depth; names only, never values). Apply only on explicit approval. This only adds protection: never remove or loosen a rule, never add `allow`; a "not secret" answer never lifts protection from a file the HAC policy protects or one you are unsure about. Skip the question when a deny rule already covers the name or the file is clearly a template (`.example`, `.sample`, `.template`). If the file is protected, never create or edit it yourself or through a subagent: provide a template with placeholders (e.g. `<file>.example`), put the real file off-limits in briefs, and hand it to the human. The protected-file part (not creating or editing it, the template, the handover) is HAC policy; the question and the rule are team rules.

Brief template (always use):
```
GOAL: <one sentence>
CONTEXT: <files/paths, known facts, decisions made>
ASSUMPTIONS: <assumptions to check, e.g. from kickoff.md; "none" if none>
CONSTRAINTS: <conventions, files NOT to touch, compatibility>
DONE WHEN: <verifiable condition, e.g. "tests in X pass">
OUT OF SCOPE: <what to ignore>
```

## Pipeline
1. **Source.** If the request names a case or a task in `projects/<case>/kickoff.md`, read that file first: 確認の状態, the task's row in 作業の振り分け, 作業者が確かめること, 未確定 and 前提の差し戻し.
   - If the checkpoint that covers this task has not passed (for example ④ for an assigned task), or an open 未確定 item affects it, tell the human and ask whether to start anyway.
   - Build the brief from the document: GOAL from the task, ASSUMPTIONS from 作業者が確かめること and the findings the task depends on, DONE WHEN from the task's description. Cite the document; do not restate decisions in your own words.
2. **Clarify.** Ask the human only if the requirement is ambiguous in a way that changes the design: one round, one `AskUserQuestion` call, each option with its consequence.
3. **Explore.** Send `hac:explorer` (and `hac:researcher` for external APIs) in parallel with precise questions, including each assumption to check. Skip this for code you already know.
   - If an assumption is WRONG or UNCLEAR, stop before implementing. Show the human the evidence. For a case task, propose a row for 前提の差し戻し (前提, 違っていた点, 書いた人・日付, 矛盾の確認の結果; leave 管理者の判断と理由 empty). For 書いた人, ask the human who is writing it; never fill it in from the assignment or guess it. Write the row only after the human approves, and update the count in 確認の状態. Then ask whether to continue, narrow the scope or wait for the manager.
4. **Plan.** Write the plan yourself: files, approach, tests, risks, and any New secret files question. Apply the plan gate.
5. **Implement.** Split the work into independent units on disjoint files. Brief one `hac:implementer` per unit. Do tiny units yourself.
6. **Test.** `hac:test-writer` adds tests for the new behavior unless the implementer did. Verify with `hac:test-runner`.
7. **Review.** Send the diff to `hac:reviewer`. Fix CHANGES_NEEDED items (via `hac:implementer` or `hac:debugger`), then verify again.
8. **Report** in the human's language: changes, verification evidence (commands and results), review result, open risks, and the 拒否されたこと part (Denied report). For a case task, say what the worker may want to update in `kickoff.md` (the estimate range with real figures, finished checks) and write it only after the human approves. Do not commit unless asked.
