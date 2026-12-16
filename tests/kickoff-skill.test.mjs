// Run: node --test tests/
// Structural checks for the kickoff Skill (spec/proposals/2026-12-09-plan-dialogue-gates.md) and for the
// workspace / per-case parts of the init and handover Skills. These check that the rules are written down;
// whether Claude follows them is checked by the interactive scenarios (proposal §12), not here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const KICKOFF = read('plugin/skills/kickoff/SKILL.md');
const INIT = read('plugin/skills/init/SKILL.md');
const HANDOVER = read('plugin/skills/handover/SKILL.md');
const front = (md) => md.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
const section = (md, start, end) => md.slice(md.indexOf(start), end ? md.indexOf(end) : undefined);

// ------------------------------------------------------------------ kickoff
test('kickoff: frontmatter names the Skill and lets Claude invoke it from plain requests', () => {
  const fm = front(KICKOFF);
  assert.match(fm, /^name: kickoff$/m);
  assert.doesNotMatch(fm, /disable-model-invocation/);
  const desc = fm.match(/^description: (.+)$/m)?.[1] ?? '';
  for (const w of ['案件', '調査', '見積', '振り分け', 'アサイン', 'investigate', 'estimate', 'assign']) assert.ok(desc.includes(w), `description mentions ${w}`);
  assert.match(desc, /Not for ordinary coding tasks or quick questions/);
});

const RULES = section(KICKOFF, '## Hard rules', '## 0. Preparation');
const PREP_ALL = section(KICKOFF, '## 0. Preparation', '## 1. Manager flow');
test('kickoff: documents only after dialogue; no estimate without ③, no assignment without ④', () => {
  assert.match(RULES, /Write a section of `kickoff\.md` only after the human has answered the checkpoint for it/);
  assert.match(RULES, /Never write an estimate that did not pass ③ or an assignment that did not pass ④/);
});
test('kickoff: questions need reading, at most 3 per checkpoint, reason in own words', () => {
  assert.match(RULES, /No yes\/no or "OK\?" questions/);
  assert.match(RULES, /At most 3 questions per checkpoint/);
  assert.match(RULES, /reason in the human's own words/);
});
test('kickoff: one AskUserQuestion per checkpoint; reasons only at decision points; re-ask once (2026-12-14)', () => {
  assert.match(RULES, /Ask them in one `AskUserQuestion` call per checkpoint/);
  assert.match(RULES, /Choosing a concrete option is a decision/);
  assert.match(RULES, /only when \(a\) they choose against the findings or the specification, \(b\) the choice changes scope, estimate or assignment substantially[^]*\(c\) they assign people/);
  assert.match(RULES, /Do not mark an option as recommended in cases \(a\) and \(b\)/);
  assert.match(RULES, /Do not judge whether a reason is good or fits the option/);
  assert.match(RULES, /ask again once; record the second answer as given/);
});
test('kickoff: creation is approved once in preparation (2026-12-14)', () => {
  assert.match(RULES, /list them and get approval, once, in preparation/);
  assert.match(RULES, /writing those files at each checkpoint needs no new approval in chat; anything else needs its own/);
  assert.match(PREP_ALL, /\*\*Approval\.\*\* List everything this case will create and ask for approval once/);
});
test('kickoff: abandoned judgment is refused; second abandonment stops with only a stop record', () => {
  assert.match(RULES, /"全部任せる"/);
  assert.match(RULES, /are refused: write nothing/);
  assert.match(RULES, /A second abandonment at the same checkpoint \(or the same pushback item\): stop/);
  assert.match(RULES, /`区切り<n>で停止（判断が得られなかった）`/);
  assert.match(RULES, /Count per checkpoint/);
});
test('kickoff: "分からない" is accepted with who and by when', () => {
  assert.match(RULES, /"分からない" is a valid answer/);
  assert.match(RULES, /who will confirm it and by when/);
});
test('kickoff: non-interactive runs stop and create no drafts', () => {
  assert.match(RULES, /In a non-interactive run, or when the human cannot answer, stop at the current checkpoint/);
  assert.match(RULES, /create no document content \(no drafts\)/);
});
test('kickoff: humans assign people; no ability ratings', () => {
  assert.match(RULES, /the human chooses and gives the reason/);
  assert.match(RULES, /Never rate people's ability/);
});
test('kickoff: protected files stay unread, also in repos/', () => {
  assert.match(RULES, /The HAC policy's protected files stay unread, also in `repos\/`/);
});
test('kickoff: repositories are read-only; no pull/fetch/checkout/commit/push', () => {
  assert.match(RULES, /Never pull, fetch, checkout, commit or push/);
});
test('kickoff: create only after approval; never delete, move or overwrite', () => {
  assert.match(RULES, /list them and get approval/);
  assert.match(RULES, /Never delete, move or overwrite existing files or folders/);
});
test('kickoff: recorded answers never widen permissions (B5)', () => {
  assert.match(RULES, /never authorizes anything beyond writing the kickoff document/);
});
test('kickoff: no approval wording opens protected files', () => {
  for (const re of [/approv\w*[^.\n]*\b(may|can)\b[^.\n]*\b(read|open)\b[^.\n]*protected/i, /unless the user (approves|asks)/i]) assert.doesNotMatch(KICKOFF, re);
});

// B-18 (2026-12-16): files that may hold secrets, which the case will add, are asked about at ② before they exist.
test('kickoff: new secret files are asked about at ② and only add protection (B-18)', () => {
  assert.match(RULES, /\*\*New secret files\*\*: when the case will add a framework, library or config that needs a file which may hold secrets/);
  assert.match(RULES, /name it at ② with why \(the framework's convention; names only\) and ask once, apart from the checkpoint questions/);
  assert.match(RULES, /a `Read\(<rule>\)` deny rule in the root `\.claude\/settings\.json` and a line under `## Protected files` in `\.hac\/repos\/<name>\.md`/);
  assert.match(RULES, /a bare name or wildcard, or `Read\(\*\*\/<dir>\/\*\*\)`; these match at any depth; names only, never values/);
  assert.match(RULES, /Apply only on explicit approval \(its own approval, rule 10\)\. This only adds protection: never remove or loosen a rule, never add `allow`, never edit `repos\/`; a "not secret" answer never lifts protection from a file the HAC policy protects/);
  assert.match(RULES, /Skip it when a deny rule already covers the name or the file is clearly a template/);
  assert.match(RULES, /the AI must not create or edit a protected file: it gives a template with placeholders and the human creates the real file/);
  assert.match(RULES, /That handling is HAC policy \(protected files\); the question and the rule are this skill's rules, not HAC policy\./);
});

const PREP = section(KICKOFF, '## 0. Preparation', '## 1. Manager flow');
test('kickoff: preparation covers workspace, freshness, position, case, scope, format, members', () => {
  for (const re of [/\*\*Workspace\.\*\*/, /`repos\/`/, /`projects\/`/, /\*\*Freshness\.\*\*/, /git -C repos\/<name> rev-parse HEAD/, /\*\*Position\.\*\*/, /管理者, 作業者 or その他/, /\*\*Case\.\*\*/, /\*\*Scope\.\*\*/, /\*\*Format\.\*\*/, /\*\*Members\*\*/]) assert.match(PREP, re);
});
test('kickoff: case folder names are checked for characters Windows cannot use', () => {
  assert.match(PREP, /Reject `\\ \/ : \* \? " < > \|`, control characters, and leading or trailing spaces or dots/);
  assert.match(PREP, /If the folder exists, do not overwrite/);
});
test('kickoff: checkpoints ①②⑤ always; ③ and ④ by scope, not by case size', () => {
  const flow = section(KICKOFF, '## 1. Manager flow', '## 2. Pushback');
  assert.match(flow, /Checkpoints do not change with case size/);
  assert.match(flow, /①, ② and ⑤ always run\. ③ runs when the scope includes 見積もり, ④ when it includes 振り分け/);
  for (const c of ['① 目的', '② 調査の後', '③ 見積もりの前', '④ 振り分けの前', '⑤ 資料にする']) assert.ok(flow.includes(c), c);
});
test('kickoff: pushback is shown first to the manager and decided under the same rules', () => {
  const p = section(KICKOFF, '## 2. Pushback', '## 3. Worker flow');
  assert.match(p, /before anything else/);
  assert.match(p, /same rules/);
});

const TEMPLATE = section(KICKOFF, '## Standard template');
test('kickoff: standard template has the sections the flow depends on', () => {
  for (const h of ['## 確認の状態', '## 進み具合', '## 目的・範囲・やらないこと', '## 調査の結果', '## 矛盾と、その判断', '## 見積もり（たたき台）', '## 作業の振り分け', '## 未確定', '## 作業者が確かめること', '## 前提の差し戻し（作業者が書く）']) assert.ok(TEMPLATE.includes(h), h);
  for (const f of ['範囲：', '通った区切り：', '未確定：', '対応していない差し戻し：', '今の区切り：', '調べたリポジトリの版：']) assert.ok(TEMPLATE.includes(f), f);
  assert.match(TEMPLATE, /\| 前提 \| 違っていた点 \| 書いた人・日付 \| 矛盾の確認の結果 \| 管理者の判断と理由 \|/);
});

// ------------------------------------------------------------------- init (workspace mode)
test('init: workspace mode is detected only from repos/ with git repositories; single-project mode unchanged', () => {
  assert.match(INIT, /\*\*Workspace mode\*\*: the current directory has `repos\/` with at least one git repository inside/);
  assert.match(INIT, /Otherwise use single-project mode/);
});
test('init: workspace output is system.md plus repos/<name>.md, with branch and commit', () => {
  assert.match(INIT, /`\.hac\/system\.md`/);
  assert.match(INIT, /`\.hac\/repos\/<name>\.md`/);
  assert.match(INIT, /branch: <branch> \| commit: <full commit>/);
  assert.match(INIT, /In workspace mode it imports `\.hac\/system\.md` instead of `\.hac\/project\.md`/);
});
test('init: rerun in workspace mode re-investigates only changed or new repositories', () => {
  assert.match(INIT, /Investigate again only repositories whose commit changed and repositories not yet listed/);
});
test('init: repository rules are copied to the root only as approved deny/ask; never allow; never settings.local.json', () => {
  assert.match(INIT, /Read `permissions\.deny` and `permissions\.ask` from each `repos\/<name>\/\.claude\/settings\.json` \(never `settings\.local\.json`\)/);
  assert.match(INIT, /never copy `allow`/);
  assert.match(INIT, /`Read\(config\/secret\.yml\)` -> `Read\(repos\/<name>\/config\/secret\.yml\)`/);
  assert.match(INIT, /list it for manual review/);
});
test('init: repositories themselves are never modified', () => {
  assert.match(INIT, /\| `repos\/<name>\/\*\*` \| Nothing/);
});
test('init: still manual-only (disable-model-invocation)', () => {
  assert.match(front(INIT), /^disable-model-invocation: true$/m);
});

// ------------------------------------------------------------------- handover (per case)
test('handover: kickoff case progress goes only to that case\'s 進み具合; unclear case -> ask', () => {
  assert.match(HANDOVER, /Progress on a kickoff case/);
  assert.match(HANDOVER, /if you cannot tell which case, ask/);
  assert.match(HANDOVER, /only the 進み具合 section of `projects\/<case>\/kickoff\.md`/);
  assert.match(HANDOVER, /A checkpoint without the human's decision is not passed/);
  assert.match(HANDOVER, /Do not touch other sections/);
});
test('handover: kickoff.md is shared, so no secrets or personal data', () => {
  assert.match(HANDOVER, /`kickoff\.md` is shared through the `projects\/` repository; the same rule applies/);
});
