---
name: review
description: Review current changes (or a given branch or commit range) with the HAC reviewer agent and report only confirmed findings. Use when the user asks for a code review of their changes ("レビューして", "この差分を見て").
argument-hint: "[対象：空=コミットしていない変更 / ブランチ名 / コミット範囲]"
---

# HAC review

Review target: $ARGUMENTS
If empty, review the uncommitted changes: `git diff HEAD` plus untracked files (protected files are skipped; note only their names).

1. Check the size with `git diff --stat`. If the diff is large (more than about 800 lines) and spans clearly separate areas, split it by area and run up to 3 `hac:reviewer` agents in parallel. Otherwise use one. Brief each in terse English: the range, the area, and the intent of the change if known (for a case task, the task in `projects/<case>/kickoff.md`).
2. Before reporting, check each high or medium finding by reading the cited code yourself. Drop findings you cannot confirm.
3. Report in the human's language: the verdict, then confirmed findings by severity, each with `path:line`, the problem, the failure scenario and a suggested fix. End with the 拒否されたこと part (below). Do not modify code unless the human asks.

HAC policy (`policy.md`): protected files stay unread, also in diffs. If an operation is denied, do not try to reach the same goal in any other way: not a reworded command (for example without the pipe, without `cd`, or with `--prefix` or `-C`), not another tool, not a subagent. This holds even when the stated reason is only about the command's form. Say what was denied and report exactly what you tried.

Team rules of this skill (not part of the HAC policy; when you cite them, call them team rules, in Japanese チームの決まり（スキル）, not HAC の方針（policy.md）): read-only tools count too: if a command that lists or reads files is denied, do not get the same listing, diff or contents with Glob, Grep or Read. Every reply in which you stop and hand back to the human ends with a part titled 拒否されたこと (in the human's language): each denied operation, yours and those in reviewers' DENIED lines, the reason shown, every attempt and what is left unreviewed; なし (none) if nothing was denied.
