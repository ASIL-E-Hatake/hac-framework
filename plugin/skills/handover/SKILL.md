---
name: handover
description: Save what the next session needs into .hac/ (personal progress, team status, project decisions) or, for a kickoff case, into its kickoff.md progress. Use when the user wraps up ("今日はここまで", "また明日", "done for now"), when multi-step work pauses unfinished, or when the user makes a decision meant for future work. Not for quick questions or finished one-step edits.
---

# HAC handover

Save only what the next session cannot recover from the code and git history. Keep it short.

1. Work out what changed this session: the objective, what got done, what remains, assumptions awaiting confirmation, decisions the user made, corrections the user gave, conflicts found.
2. Route each item to exactly one place:
   - Progress on a kickoff case (a case folder under `projects/` that `hac:kickoff` opened in this session; if you cannot tell which case, ask) → only the 進み具合 section of `projects/<case>/kickoff.md`: current checkpoint, next step, date. A checkpoint without the human's decision is not passed; do not mark it passed. Do not touch other sections. Optionally add one line to Next in `.hac/local/state.md` pointing to it (`案件 <case>: projects/<case>/kickoff.md の進み具合`).
   - Other personal progress (objective, done, next, pending confirmation) → `.hac/local/state.md`. Remove finished items; this is not a log.
   - Things the team needs (ongoing shared initiative, open question, conflict) → `.hac/status.md`. Conflicts are `C-xxx [CONFLICT] [open]`; mark `[resolved]` only with cited evidence.
   - A decision or correction the user explicitly meant for this project going forward → `.hac/decisions.md` as the next entry: `- D-xxx [DECIDED] (YYYY-MM-DD) <decision>. 理由: <reason>`, optionally `決定者` / `出典`.
   - A one-off instruction → nowhere.
   - A personal preference across projects → your user-level memory, not .hac/.
   - If the scope of a correction is unclear and getting it wrong would affect future work, ask once with your recommended scope.
3. Rules:
   - Never put secrets or personal data in these files. `kickoff.md` is shared through the `projects/` repository; the same rule applies (names needed for assignments are fine).
   - If a .hac/ file header shows a major version above 0, do not modify .hac/; tell the user the HAC plugin needs updating.
   - Keep labels honest: an item is DECIDED only if the user explicitly said so.
   - Do not edit existing DECIDED entries without the user.
   - Use the formats already in the files. If `.hac/local/state.md` is missing, create it with the sections Objective / Done / Next / Pending confirmation and the header `<!-- hac v0.3 | updated: YYYY-MM-DD -->`.
   - Keep state.md around 40 lines and status.md around 60 lines; summarize if longer.
4. Tell the user in one to three lines what you saved and where. If nothing needed saving, say so in one line.
