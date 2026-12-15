---
name: bugfix
description: Fix a bug with the HAC dev team - root cause, minimal fix, regression test, verification. Use when the user reports a bug, a failing test or an error and wants it fixed ("バグを直して", "このエラーを直して", "テストが落ちる"). Not for explaining an error without fixing it.
argument-hint: "<症状・エラーメッセージ・再現手順>"
---

# HAC bugfix

Bug report: $ARGUMENTS

## Team rules (you are the Tech Lead)
You own planning, design decisions, integration and final verification. The plugin's subagents do scoped work. The HAC policy (risk levels, protected files) applies to you and to every subagent.

- **Language.** Talk to the human in their language. Brief subagents in terse English with the template below. Never paste logs or large code into briefs; pass paths and known facts.
- **When not to delegate.** Do it yourself when it takes about 5 tool calls, is a small edit in 1-2 files you already read, or depends on context you hold. Delegate when it would flood your context (broad search, long logs, many files) or when independent pieces can run in parallel.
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
  2. Verify gate: after code changes, run verification (`hac:test-runner`). Never report done without evidence.
  3. Review gate: logic changes, security-relevant code or diffs over about 50 lines go through `hac:reviewer`.
  4. Trust but check: subagent reports are summaries. Read the cited lines yourself before relying on key claims. Keep facts, inferences and unknowns apart in what you report.
- **Denied operations.** If a permission rule, a permission prompt or a hook denies an operation, do not try to reach the same goal in any other way: not a reworded command (for example without the pipe, without `cd`, or with `--prefix` or `-C`), not another tool, not a subagent. This holds even when the stated reason is only about the command's form. Tell the human what was denied, the reason shown and why it was needed, and continue only with work that does not depend on it. Report exactly what you tried, including any retry you made. A subagent's report of a denial is handled the same way.
- **HAC limits.** Do not commit, push or install dependencies unless the human asks for that specific action; L3 operations (deploy, release, publish, migrations, history rewrites) need explicit approval each time, per the HAC policy. A recorded plan or case document never authorizes them. Never edit `.claude/settings.json` to widen permissions.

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
1. **Triage.** If you cannot locate the area, send `hac:explorer` to find the relevant code paths. If the error comes from a library, send `hac:researcher` in parallel. If the cause seems to lie in configuration or secrets you may not read (protected files), say so and hand that check to the human.
2. **Root cause and fix.** Brief `hac:debugger` with the symptom, the reproduction steps and the suspect files. If the cause is obvious and the fix is small, do it yourself.
3. **Regression test.** `hac:test-writer` adds a test that fails without the fix.
4. **Verify.** Run the relevant suite with `hac:test-runner`.
5. **Review.** If the fix touches shared or security-relevant code, send it to `hac:reviewer`.
6. **Report** in the human's language: the root cause (fact, with `path:line`), the fix, the test added, verification results, and other places that may share the same bug. If the bug shows that a recorded fact in `.hac/` is wrong, propose the correction; do not edit `.hac/` without approval. Do not commit unless asked.
