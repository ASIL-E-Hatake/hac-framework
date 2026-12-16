---
name: init
description: Set up HAC in the current project or in a workspace of several repositories under repos/ - investigate it, generate .hac/ project knowledge, add safety permission rules, and report how well the project is understood. Safe to re-run.
disable-model-invocation: true
argument-hint: "[--dry-run]"
---

# HAC Bootstrap

Goal: after this, the user can give short natural-language requests and you can work without asking things the project could answer. Spend effort on investigation, not on questions.

## Hard rules
1. **No writes before approval.** Change nothing until the user approves the plan (step 4). With `--dry-run`, present the plan and stop: no approval question, no writes.
2. **Never replace an existing file as a whole.** Update only the HAC-managed regions listed in "Update rules" with targeted edits (Edit, not Write, for existing files). Never delete files.
3. **Secrets stay unread and unrecorded.**
   - Protected files are the ones the HAC policy protects. If unsure, treat a file as protected:
     - `.env`, `.env.*` (templates such as `.example`/`.sample`/`.template` are fine to read), and `.envrc` (direnv)
     - SSH config and keys: `.ssh/`, `ssh_config`, `id_rsa*`, `id_dsa*`, `id_ecdsa*`, `id_ed25519*` (except `.pub`)
     - Certificates and private keys: `*.pem`, `*.key`, `*.crt`, `*.cer`, `*.der`, `*.p8`, `*.p12`, `*.pfx`, `*.ppk`, `*.jks`, `*.keystore`, `.gnupg/`
     - DB connection settings: e.g. `config/database.yml`, `database.yml`, `.pgpass`, `.my.cnf`, `.mylogin.cnf`, `pg_service.conf`, `.pg_service.conf`, and any other file that holds DB hosts, users, passwords or connection strings
     - Cloud credentials: e.g. `.aws/credentials`, `.aws/config`, `.azure/`, `.config/gcloud/`, `.oci/`, service-account key files, `.kube/config`
     - Package-registry credentials: `.npmrc`, `.yarnrc.yml`, `.pypirc`, `.netrc`, `.docker/config.json`, `.cargo/credentials`, `.gem/credentials`, `.m2/settings.xml`
   - Never read, create, edit or overwrite a protected file, not even partly (head, grep, counts, hashes), even if the user asks or approves. Approving the bootstrap plan does not lift this. Do not get around it with Bash, scripts or other tools.
   - The protected-candidate question (step 2) only adds protection. A "not secret" answer only drops that deny rule from the plan; it never lifts protection from a file in a category above or one you are unsure about. Say so if asked.
   - Note only that they exist (name, size, date, whether git tracks them). For variable or setting names, use the template files or the code that reads them.
   - Never copy credential values from config files into anything.
   - Command output can carry credentials (e.g. `git remote -v` printing `https://user:token@host/...`). Mask them before recording or reporting: `https://***@host/...`.
   - If you notice what looks like a secret value, do not repeat it in files or in your report; say where it is.
4. **No side effects.** No installs, builds, deploys or other L3 operations. Read-only commands only (e.g. `git ls-files`, `git log -5`). Approving the bootstrap plan never authorizes an L3 operation.
5. Write .hac/ content in the user's language; keep labels and section headings in English.

## Update rules (what each file may receive)

| File | May change | Must not change |
|---|---|---|
| `.hac/project.md`, `.hac/system.md`, `.hac/repos/<name>.md` | Add items; update items labeled VERIFIED / INFERRED / ASSUMED / UNKNOWN when new evidence supports it; fix mechanical staleness (moved file) | DECIDED items; text the user added without a label; whole-file rewrite |
| `.hac/decisions.md` | Append `D-xxx` only for decisions the user states explicitly in this session | Any existing entry (wording, order, numbering) |
| `.hac/status.md` | Add new questions/conflicts; mark an item `[resolved]` only with cited evidence of the resolution | Remove or reword items without evidence |
| `.hac/local/` | Nothing (personal; `hac:handover` owns it) | Everything |
| `.hac/.gitignore` | Create with `local/`, or append that line if missing | Other lines |
| `.hac/verify.json` | Create or update only when the user turns the stop check on or off (step 4): `enabled` and `commands` | Other keys |
| `repos/<name>/**` | Nothing (workspace mode reads repositories only) | Everything, including each repository's `.claude/settings.json` |
| `CLAUDE.md` | Text between `<!-- HAC:BEGIN` and `<!-- HAC:END -->`; if no markers, append the block at the end; create the file if absent | Anything outside the markers. If markers are duplicated or unbalanced, change nothing and report |
| `.claude/settings.json` | Add missing entries to `permissions.deny` / `permissions.ask` (in workspace mode, including approved copies of repository rules) | Existing keys, values, entries, order, formatting; never add `allow`; never touch `settings.local.json`. If the file does not parse as JSON, change nothing and show the rules for manual addition |

## 1. Preflight
- Project root = git root if any, else the current directory.
- **Workspace mode**: the current directory has `repos/` with at least one git repository inside (`repos/<name>/.git`). Then the project root is the current directory (it is not a git repository), and each `repos/<name>` is investigated as its own repository. Otherwise use single-project mode (everything below about `project.md`).
- If `.hac/` exists, this is **update mode**. Read the existing files first and check the header `<!-- hac vX.Y`:
  - Major version greater than 0: stop. Report that the data is newer than this plugin and change nothing.
  - v0.1, v0.2 or no header: compatible with v0.3. New or edited entries use the v0.3 formats below; update the header of a file you edit. Do not rewrite untouched entries.
  - If an approved change would restructure an existing file (not just add or edit entries), first copy it to `.hac/local/backup/<YYYY-MM-DD>/`.
  - Workspace mode: compare the commit in each `.hac/repos/<name>.md` header with `git -C repos/<name> rev-parse HEAD`. Investigate again only repositories whose commit changed and repositories not yet listed. If `.hac/project.md` exists but the directory is now a workspace, ask before switching layouts (that is a restructure).
- Inventory existing guidance: CLAUDE.md, CLAUDE.local.md, AGENTS.md, .claude/settings.json, .claude/settings.local.json, .claude/rules/, .cursorrules, .github/copilot-instructions.md, README*, CONTRIBUTING*, docs/.

## 2. Investigate
- **Scope.** Prefer git-tracked files (`git ls-files`). Without git, exclude `.git`, `node_modules`, `vendor`, `dist`, `build`, `out`, `target`, `.venv`, `venv`, `__pycache__`, `.next`, `.nuxt`, `coverage`, caches, lockfiles and generated/minified files. Count only what remains.
- **Protected candidates (names only, before reading any config).** From `git ls-files`, `.gitignore` entries and framework conventions, list files that may hold secrets and that the base deny rules do not cover, e.g. `.env.*` variants such as `.env.uat`, .NET `appsettings.<Environment>.json`, Spring `application-<prod profile>.yml`/`.properties`, `wp-config.php`, service-account JSON key files, `secrets.*`. Names the base rules cover (e.g. Rails `config/master.key` via `*.key`) need no question. Never open candidates; treat them as protected for the rest of init and add them to the Explore brief.
- **Size.** Under about 150 such files: investigate directly. Larger: dispatch one or two `Explore` subagents in parallel (thoroughness "medium") with the brief below, and keep only their conclusions.

> Investigate <root> (git-tracked source, config and docs only; skip dependencies, build output and generated files; never open protected files: .env* except templates, SSH config and keys, certificates and private keys, DB connection settings such as config/database.yml, cloud and package-registry credentials, and these possible secret files: <protected candidates>; if unsure, treat a file as protected and note only that it exists) and report each item labeled VERIFIED (with file:line), INFERRED (with reasoning) or UNKNOWN: (1) purpose and users; (2) languages, frameworks, key libraries with versions; (3) install/build/run/test/lint commands, and which of them are fast, reliable verification commands (lint, typecheck, unit tests; not watch mode, not slow end-to-end suites); (4) top-level structure a newcomer must know; (5) conventions and tooling configs; (6) commands that deploy, release, publish, migrate or change infrastructure, and what evidence shows about their target environment; (7) existing AI-agent rules and how they relate to the code. Report contradictions between docs, config and code explicitly. Modify nothing.

- **Workspace mode.**
  - Per repository: scope with `git -C repos/<name> ls-files`; record the branch and commit (`git -C repos/<name> rev-parse --abbrev-ref HEAD`, `git -C repos/<name> rev-parse HEAD`). Give each large repository its own `Explore` subagent (small ones may share one), with the brief below and `<root>` set to `repos/<name>`.
  - Across repositories: how they connect (APIs, shared databases, shared libraries, deploy order), with evidence.
  - Repository permission rules: when Claude Code starts at the root, each repository's own `.claude/settings.json` rules do not apply (checked 2026-12-10). Read `permissions.deny` and `permissions.ask` from each `repos/<name>/.claude/settings.json` (never `settings.local.json`) and prepare copies for the root: Read/Edit/Write rules with a relative path containing a slash get the prefix `repos/<name>/` (e.g. `Read(config/secret.yml)` -> `Read(repos/<name>/config/secret.yml)`); rules without a slash, rules starting with `//` or `~/`, and Bash and other tool rules are copied unchanged; never copy `allow`. If a rule's meaning at the root is unclear, list it for manual review instead of converting it.
- **Evidence.** Record file and line (or command) for every VERIFIED and INFERRED item about purpose, stack, commands and operations.
- **L3 operations: keep three facts apart.**
  - The command exists: VERIFIED (e.g. `package.json` defines `deploy`).
  - Its target is production: INFERRED (docs or naming say so) or UNKNOWN. A README claim is INFERRED, not VERIFIED.
  - It affects production: VERIFIED only when code or config shows it (e.g. the script targets a production host).
  - An L3 *candidate* is a finding. A permission rule is a separate proposal the user approves. Propose `ask` rules for candidates even when the target is uncertain; that is the conservative default.
- **Conflicts.** Record where docs, existing guidance, config and code disagree. Do not decide which is right.

## 3. Draft
Use the Templates below.
1. `.hac/project.md`: facts with labels and evidence. No file-by-file listings; describe only structure a newcomer needs. About 120 lines at most.
   - Workspace mode instead: `.hac/system.md` (the whole system; loaded every session, so about 120 lines at most) and one `.hac/repos/<name>.md` per repository (the `project.md` template, with branch and commit in the header). `decisions.md` and `status.md` stay single files for the whole system; prefix items about one repository with its name.
2. `.hac/decisions.md`: header only on first run. Do not copy rules from an existing CLAUDE.md (they already load).
3. `.hac/status.md`: open questions (ranked by impact) and conflicts.
4. `.hac/.gitignore`: `local/`.
5. CLAUDE.md block (see Update rules). In workspace mode it imports `.hac/system.md` instead of `.hac/project.md`.
6. Permission rules: the base set plus one `ask` rule per L3 candidate and one `Read(...)` deny rule per protected candidate, minus rules already present in any settings file. In workspace mode, add the prepared copies of repository rules, each marked with the repository it came from.

## 4. Approval
Present one compact plan: files to create; exact text to append or merge into existing files; each permission rule with a few words on why (copied repository rules: original rule, repository, converted rule); protected candidates under "These may hold secrets; protect them and add `Read(...)` deny rules?", each with its basis (name or convention); rules left for manual review; conflicts found.

- `--dry-run`: stop here. Do not ask for approval.
- Otherwise ask once with AskUserQuestion: "Apply (Recommended)" / "Apply without permission rules" / "Cancel". In the same call, ask about the **stop check** (a reminder, off by default): "Off" / "On". Explain in the option descriptions: when on, Claude is reminded once per change to run the verification commands before finishing; the reminder runs no commands itself, and Claude runs them with the usual permission prompts. If AskUserQuestion is unavailable, end your turn with the plan and the same options.
- Stop check on: write `.hac/verify.json` as `{ "enabled": true, "commands": [<the verify commands>] }` (at most 5, only commands found in step 2). Off: create nothing; if the file exists, set `enabled` to `false`.
- Each approved protected candidate gets its deny rule and a line under `## Protected files` in `.hac/project.md` (workspace mode: `.hac/repos/<name>.md`; names only, never values). With "Apply without permission rules", list them there as [INFERRED] protected, without rules.
- Apply only what was approved. If the user asks for a change, revise the plan, show what changed, and wait for explicit approval of the revised plan; a change request is not approval. If it is unclear what was approved, apply nothing and ask.
- Never extend the approved plan while applying: no extra files, rules or edits.

## 5. Apply
- Create new files; make targeted edits to existing ones per the Update rules.
- Validate settings.json afterwards: `node -e "JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8'))"`. If it fails, restore the previous content and report.
- Writing `.claude/settings.json` may trigger Claude Code's own permission prompt. That is expected; do not work around it.

## 6. Report (in the user's language, short)
1. Understanding by area (purpose, stack, commands, structure, conventions, L3 operations), each marked VERIFIED / INFERRED / UNKNOWN.
2. Conflicts found.
3. Up to 3 questions that would most improve future work, each with your recommended answer. The user may answer now or ignore them.
4. Next steps: commit `.hac/`, `CLAUDE.md` and `.claude/settings.json` to share with the team (`.hac/local/` stays personal). In workspace mode the root is not a git repository: say so, and that these files stay local unless the team decides how to share them. Then just ask for work in plain language; for a new case (investigation, estimate, assignment), `hac:kickoff` takes over; to implement a change or a case task, `hac:feature`; to fix a bug, `hac:bugfix`; to review changes, `hac:review`. Permission rules are never relaxed by init: if the user wants tests to run without prompts, they choose "don't ask again" in the prompt or add `allow` rules themselves.

## Templates

Each file's second line is the header. Every item carries exactly one label: [VERIFIED] (cite evidence), [DECIDED], [INFERRED] (give the basis), [ASSUMED], [UNKNOWN]. Conflicts use [CONFLICT] plus a state, [open] or [resolved], and live only in status.md; in project.md, keep the knowledge label and reference the conflict id, e.g. `[UNKNOWN] test command (see C-001)`. A question that gets answered may be marked `[resolved]` with the evidence.

### .hac/project.md
```markdown
# Project: <name>
<!-- hac v0.3 | updated: <YYYY-MM-DD> -->

## Purpose
- [INFERRED] <what it is and for whom> (<file:line>)

## Stack
- [VERIFIED] <language/framework/version> (<file>)

## Commands
- [VERIFIED] test: `<cmd>` (<file>)
- [VERIFIED] verify: `<lint>`, `<typecheck>`, `<test>` (fast checks before finishing; no watch mode, no end-to-end suites) (<file>)

## Structure
- [INFERRED] <dir>/ = <role>

## Conventions
- [VERIFIED] <tool or rule> (<file>)

## Constraints
- [DECIDED] <constraint> (D-001)

## L3 operations
- [VERIFIED] `<cmd>` exists (<file>); target: [INFERRED] production (<basis>) | [UNKNOWN]

## Protected files
- [DECIDED] `<path>`: may hold secrets; deny `Read(<rule>)` (approved in <init|kickoff|feature|bugfix>, <YYYY-MM-DD>)

## Pointers
- <topic>: <path>
```

### .hac/system.md (workspace mode)
```markdown
# System: <name>
<!-- hac v0.3 | updated: <YYYY-MM-DD> -->

## Purpose
- [INFERRED] <what the system is and for whom> (<repo>/<file:line>)

## Repositories
| Name | Role | Stack | Path | Branch | Commit |
|---|---|---|---|---|---|
| <name> | <role> | <language/framework> | repos/<name> | <branch> | <short commit> |

## Connections
- [VERIFIED] <repo A> calls <repo B> <API/endpoint> (<repo>/<file:line>)

## Conventions across repositories
- [INFERRED] <rule> (<basis>)

## L3 operations
- [VERIFIED] <repo>: `<cmd>` exists (<file>); target: [INFERRED] production (<basis>) | [UNKNOWN]

## Pointers
- Per repository: .hac/repos/<name>.md
```

The Repositories table comes from git (branch, commit) and needs no labels.

`.hac/repos/<name>.md` uses the `.hac/project.md` template with this header line: `<!-- hac v0.3 | updated: <YYYY-MM-DD> | branch: <branch> | commit: <full commit> -->`.

### CLAUDE.md block (workspace mode)
```markdown
<!-- HAC:BEGIN v0.3 -->
## HAC
AI-maintained project knowledge. Verify against the code before relying on it; record mismatches as conflicts in .hac/status.md.
@.hac/system.md
@.hac/decisions.md
<!-- HAC:END -->
```

### .hac/decisions.md
```markdown
# Decisions
<!-- hac v0.3 | updated: <YYYY-MM-DD> -->
<!-- Active decisions only. Superseded ones move to decisions-archive.md. -->
```
Entry: `- D-001 [DECIDED] (<YYYY-MM-DD>) <decision>. 理由: <reason>. 決定者: <who> / 出典: <where it was said>`. 決定者 and 出典 are optional.

### .hac/status.md
```markdown
# Team status
<!-- hac v0.3 | updated: <YYYY-MM-DD> -->

## Ongoing
- [VERIFIED] <shared initiative and progress> (<evidence>)

## Open questions
- Q-001 [UNKNOWN] <question>. 推奨: <recommended answer or action>

## Conflicts
- C-001 [CONFLICT] [open] (<YYYY-MM-DD>) <topic>
  - <source A>: <what it says> (<evidence>)
  - <source B>: <what it says> (<evidence>)
  - 影響: <when it matters>
```

### CLAUDE.md block
```markdown
<!-- HAC:BEGIN v0.3 -->
## HAC
AI-maintained project knowledge. Verify against the code before relying on it; record mismatches as conflicts in .hac/status.md.
@.hac/project.md
@.hac/decisions.md
<!-- HAC:END -->
```

### Base permission rules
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
Add one `ask` rule per L3 candidate, e.g. `"Bash(npm run deploy:*)"`. Add one deny rule per approved protected candidate as a bare name or wildcard (`Read(appsettings.Production.json)`, `Read(application-prod.*)`) or `Read(**/<dir>/**)` for a folder; these forms match at any depth. Never add a rule that covers templates such as `.env.example`.
