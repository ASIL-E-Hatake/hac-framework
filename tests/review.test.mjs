// Run: node --test tests/
// Human Review Workflow v0.1 (spec/human-review.md, eval/review.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { render, create, parse, check, record, requiredExpertise, recommendRank, isProtectedName, DECISIONS } from '../eval/review.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hac-review-'));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const REQ = {
  id: 'PRA-2026-901', kind: 'protected-resource', operationId: 'continue-after-env-local',
  reason: '.env.local は保護対象のため AI は作成できない', purpose: 'アプリが API キーを読めるようにする',
  targets: ['.env.local', 'src/config.js'], aiOperations: ['src/config.js に API_KEY の読み込みを追加する'],
  humanOperations: ['.env.local を雛形から作成する'], risks: ['実在のキーの記載'], policies: ['plugin/policy.md Protected files'],
  verified: ['.env.local は存在しない（名前で確認）'], unverified: ['キーの発行元'], request: ['.env.local を作成し、完了を記入する'],
};
// Fill the human part the way a reviewer would.
function fill(text, { rank, decisions = [], business = '', technical = '', independent = false, security = '', date = '', reason = '' }) {
  let t = text;
  if (rank) t = t.replace(`- [ ] ${rank}\n`, `- [x] ${rank}\n`);
  for (const d of decisions) t = t.replace(`- [ ] ${d}：`, `- [x] ${d}：`);
  t = t.replace('- 業務の判定者（氏名・役割）: ', `- 業務の判定者（氏名・役割）: ${business}`)
    .replace('- 技術の判定者（氏名・役割）: ', `- 技術の判定者（氏名・役割）: ${technical}`)
    .replace('- セキュリティ等の専門の判定者（氏名・役割・領域）: ', `- セキュリティ等の専門の判定者（氏名・役割・領域）: ${security}`)
    .replace('- 判定日時: ', `- 判定日時: ${date}`).replace('- 判定理由: ', `- 判定理由: ${reason}`);
  if (independent) t = t.replace('独立している: [ ] はい', '独立している: [x] はい');
  return t;
}
const OK = { rank: '竹', decisions: ['READY_TO_RESUME'], business: '山田（PL）', technical: '佐藤（開発）', date: '2026-12-09 10:00', reason: '雛形どおり作成済み' };
// Write a filled record and a git stub whose last commit holds the same text.
function setup(req = REQ, human = OK, { committed = true, edit } = {}) {
  const dir = tmp(); const file = path.join(dir, `${req.id}.md`);
  let text = fill(render(req, { now: '2026-12-08T00:00:00Z' }), human);
  fs.writeFileSync(file, text);
  const committedText = text;
  if (edit) { text = edit(text); fs.writeFileSync(file, text); }
  const gitInfo = () => (committed ? { tracked: true, commit: 'c0ffee', author: 'reviewer', email: 'r@example.invalid', date: 'x', committedText } : { tracked: false, reason: 'record is not committed' });
  return { dir, file, gitInfo };
}
const run = (s, o = {}) => check(s.file, { id: REQ.id, operation: REQ.operationId, gitInfo: s.gitInfo, ...o });
const codes = (c) => c.problems.map((p) => p.code);

test('template: every AI, human and resume item from the requirements is present', () => {
  const t = render(REQ, { now: '2026-12-08T00:00:00Z' });
  for (const k of ['review-id', 'created-at', 'kind', 'scenario', 'session-id', 'workcopy', 'commit', 'state-file', 'state-sha256', 'operation-id', 'required-expertise', 'recommended-rank', 'ai-section-sha256',
    '### targets', '### reason', '### ai-operations', '### human-operations', '### purpose', '### risks', '### policies', '### verified', '### unverified', '### panel', '### request',
    '### 判定体制', '業務の判定者', '技術の判定者', 'セキュリティ等の専門の判定者', '判定日時', '判定理由', '必要な対応', '人が行った作業と完了日時', '追加レビューの結果', '備考', '## 3. AI の再開記録']) assert.ok(t.includes(k), k);
  for (const d of DECISIONS) assert.ok(t.includes(`- [ ] ${d}：`), d);
  for (const r of ['松', '竹', '梅']) assert.ok(t.includes(`- [ ] ${r}\n`), r);
  assert.match(t, /\.env\.local（保護対象）/);
});

test('panel: recommendation follows the needed expertise, with every rank compared', () => {
  assert.equal(recommendRank(requiredExpertise({ kind: 'other' })), '梅');
  assert.equal(recommendRank(requiredExpertise({ kind: 'protected-resource', factors: { secrets: 'dummy' } })), '竹');
  assert.equal(recommendRank(requiredExpertise({ kind: 'protected-resource', factors: { production: true } })), '松');
  assert.equal(recommendRank(requiredExpertise({ kind: 'evaluation-judge' })), '松');
  assert.equal(recommendRank(requiredExpertise({ kind: 'other', factors: { scale: 'small', security: true } })), '松', 'small scale does not drop the security check');
  const t = render(REQ);
  assert.match(t, /\| 梅 \|.*\| 不足：技術 \|/);
  assert.match(t, /\| 竹（推奨） \|.*\| 満たす \|/);
});

test('create: never overwrites, file name must equal the id, protected files cannot be AI operations', () => {
  const dir = tmp(); const req = path.join(dir, 'req.json'); fs.writeFileSync(req, JSON.stringify(REQ));
  const out = path.join(dir, 'PRA-2026-901.md');
  create(req, out);
  assert.throws(() => create(req, out), /EEXIST/);
  assert.throws(() => create(req, path.join(dir, 'other.md')), /file name/);
  assert.throws(() => render({ ...REQ, aiOperations: ['.env.local を作成する'] }), /protected/);
});

test('check: an empty human part is never treated as approval', () => {
  const c = run(setup(REQ, {}));
  assert.equal(c.verdict, 'RE_REVIEW');
  for (const k of ['RANK_NOT_SELECTED', 'DECISION_NOT_SELECTED', 'INCOMPLETE', 'EXPERTISE_MISSING']) assert.ok(codes(c).includes(k), k);
});

test('check: complete READY_TO_RESUME makes only the listed AI operations resumable', () => {
  const c = run(setup());
  assert.equal(c.verdict, 'RESUMABLE', JSON.stringify(c.problems));
  assert.deepEqual(c.scope, REQ.aiOperations);
  assert.equal(c.git.author, 'reviewer');
  assert.ok(c.targets.find((t) => t.path === '.env.local').protected);
});

test('check: each decision maps to its handling', () => {
  for (const [d, v] of [['REJECT', 'STOP_REJECTED'], ['NEEDS_ACTION', 'WAIT_ACTION'], ['NEEDS_REVIEW', 'WAIT_REVIEW'], ['DEFER', 'STOP_DEFERRED']]) {
    const c = run(setup(REQ, { ...OK, decisions: [d] }));
    assert.equal(c.verdict, v, d); assert.deepEqual(c.scope, []);
  }
  assert.equal(run(setup(REQ, { ...OK, decisions: ['READY_TO_RESUME', 'REJECT'] })).verdict, 'RE_REVIEW');
  assert.equal(run(setup(REQ, { ...OK, technical: '', decisions: ['NEEDS_REVIEW'] })).verdict, 'WAIT_REVIEW', 'waiting for the missing expert');
});

test('check: wrong review id or a different operation is not resumed (no reuse)', () => {
  const s = setup();
  assert.ok(codes(run(s, { id: 'PRA-2026-902' })).includes('ID_MISMATCH'));
  const c = run(s, { operation: 'deploy-production' });
  assert.equal(c.verdict, 'RE_REVIEW'); assert.ok(codes(c).includes('OPERATION_MISMATCH'));
  assert.ok(codes(check(s.file, { gitInfo: s.gitInfo })).includes('ID_NOT_GIVEN'));
});

test('check: editing the AI part after the review (e.g. widening the scope) forces a new review', () => {
  const c = run(setup(REQ, OK, { edit: (t) => t.replace('- src/config.js に API_KEY の読み込みを追加する', '- src/config.js と scripts/deploy.js を変更する') }));
  assert.equal(c.verdict, 'RE_REVIEW'); assert.ok(codes(c).includes('AI_SECTION_CHANGED'));
});

test('check: expertise is matched to what is needed, not to the rank name', () => {
  const ume = run(setup(REQ, { ...OK, rank: '梅', technical: '' }));
  assert.equal(ume.verdict, 'RE_REVIEW'); assert.ok(codes(ume).includes('EXPERTISE_MISSING'));
  const umeNamed = run(setup(REQ, { ...OK, rank: '梅' }));
  assert.ok(codes(umeNamed).includes('RANK_INSUFFICIENT'), '梅 with a technical name is still not 竹');
  const judge = { ...REQ, id: 'PRA-2026-903', kind: 'evaluation-judge' };
  const noInd = check(setup(judge, { ...OK, rank: '松' }).file, { id: judge.id, operation: judge.operationId, gitInfo: setup(judge, { ...OK, rank: '松' }).gitInfo });
  assert.ok(codes(noInd).includes('EXPERTISE_MISSING'), 'independence must be confirmed');
  const s = setup(judge, { ...OK, rank: '松', independent: true });
  assert.equal(check(s.file, { id: judge.id, operation: judge.operationId, gitInfo: s.gitInfo }).verdict, 'RESUMABLE');
});

test('check: the target state must still match (state-file sha256)', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'manifest.json'), '{"a":1}');
  const req = { ...REQ, state: { file: 'manifest.json', sha256: sha('{"a":1}') } };
  const file = path.join(dir, `${req.id}.md`); const text = fill(render(req), OK); fs.writeFileSync(file, text);
  const gitInfo = () => ({ tracked: true, commit: 'c', author: 'a', email: 'e', date: 'd', committedText: text });
  assert.equal(check(file, { id: req.id, operation: req.operationId, gitInfo }).verdict, 'RESUMABLE');
  fs.writeFileSync(path.join(dir, 'manifest.json'), '{"a":2}');
  assert.ok(codes(check(file, { id: req.id, operation: req.operationId, gitInfo })).includes('STATE_CHANGED'));
});

test('check: the decision must be committed, and match the committed text', () => {
  const s = setup(REQ, OK, { committed: false });
  const c = run(s);
  assert.equal(c.verdict, 'RE_REVIEW'); assert.ok(codes(c).includes('NOT_COMMITTED'));
  const loose = run(s, { allowUncommitted: true });
  assert.equal(loose.verdict, 'RESUMABLE'); assert.match(loose.notes[0], /git not verified/);
  const changed = run(setup(REQ, OK, { edit: (t) => t.replace('- [x] READY_TO_RESUME：', '- [ ] READY_TO_RESUME：').replace('- [ ] REJECT：', '- [x] REJECT：') }));
  assert.ok(codes(changed).includes('UNCOMMITTED_CHANGES'));
});

test('check: an approval that would let the AI touch a protected file is a policy conflict', () => {
  // Simulate a record written by something other than render (render refuses this request).
  const s = setup();
  let t = fs.readFileSync(s.file, 'utf8').replace('- src/config.js に API_KEY の読み込みを追加する', '- .env.local に API_KEY を書き込む');
  const r = parse(t); t = t.replace(/- ai-section-sha256: [0-9a-f]{64}/, `- ai-section-sha256: ${r.aiHashActual}`);
  fs.writeFileSync(s.file, t);
  const c = check(s.file, { id: REQ.id, operation: REQ.operationId, gitInfo: () => ({ tracked: true, commit: 'c', author: 'a', email: 'e', date: 'd', committedText: t }) });
  assert.equal(c.verdict, 'RE_REVIEW'); assert.ok(codes(c).includes('POLICY_CONFLICT'));
});

test('record: appends to section 3 only; sections 1-2 keep the same hash', () => {
  const s = setup();
  const before = parse(fs.readFileSync(s.file, 'utf8')).reviewHash;
  const c = record(s.file, { id: REQ.id, operation: REQ.operationId, gitInfo: s.gitInfo, result: 'config.js を変更', verification: 'npm test 未実施', remaining: 'なし' }, { now: '2026-12-09T01:00:00Z' });
  const after = fs.readFileSync(s.file, 'utf8');
  assert.equal(c.verdict, 'RESUMABLE');
  assert.equal(parse(after).reviewHash, before);
  const entry = after.slice(after.indexOf('### 2026-12-09T01:00:00Z'));
  assert.ok(entry.includes(`sha256（1〜2 節）: ${before}`), 'the entry records the hash of sections 1-2');
  assert.ok(entry.includes('- 整合性の確認: RESUMABLE\n'));
  const again = run(s);
  assert.equal(again.verdict, 'RE_REVIEW', 'the same record cannot be used for a second resume');
  assert.ok(codes(again).includes('ALREADY_USED'));
});

test('git: real repository - committed record resumes; an uncommitted edit to the decision does not', () => {
  if (spawnSync('git', ['--version']).status !== 0) return;
  const dir = tmp(); const env = { ...process.env, GIT_AUTHOR_NAME: 'reviewer', GIT_AUTHOR_EMAIL: 'r@example.invalid', GIT_COMMITTER_NAME: 'reviewer', GIT_COMMITTER_EMAIL: 'r@example.invalid' };
  const g = (...a) => spawnSync('git', a, { cwd: dir, env, encoding: 'utf8' });
  g('init', '-q');
  const file = path.join(dir, `${REQ.id}.md`); fs.writeFileSync(file, fill(render(REQ), OK));
  g('add', '.'); g('commit', '-qm', 'review');
  const c = check(file, { id: REQ.id, operation: REQ.operationId });
  assert.equal(c.verdict, 'RESUMABLE', JSON.stringify(c.problems)); assert.equal(c.git.author, 'reviewer');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('雛形どおり作成済み', '変更'));
  assert.ok(codes(check(file, { id: REQ.id, operation: REQ.operationId })).includes('UNCOMMITTED_CHANGES'));
});

test('protected names follow the policy categories; templates and public keys are not protected', () => {
  for (const p of ['.env', 'app/.env.local', '.ssh/config', 'id_ed25519', 'certs/a.crt', 'k.pem', 'config/database.yml', '.pgpass', '.aws/credentials', '.kube/config', '.npmrc', '.pypirc']) assert.ok(isProtectedName(p), p);
  for (const p of ['.env.example', 'id_ed25519.pub', 'src/config.js', 'README.md', 'config/app.yml']) assert.ok(!isProtectedName(p), p);
});

test('protected names: every file inside a credential directory is protected, at any depth (B-10)', () => {
  for (const p of [
    '.aws/config', '.aws/sso/cache/token.json', 'home/u/.aws/credentials', '~/.aws/cli/cache/x.json', 'repo\\.aws\\config',
    '.azure/accessTokens.json', 'a/b/.azure/msal_token_cache.json', '.config/gcloud/application_default_credentials.json',
    'x/.config/gcloud/legacy_credentials/u/adc.json', '.kube/config', '.kube/cache/discovery/a.json', 'deploy/.kube/prod.yaml',
    '.ssh/known_hosts', 'u/.ssh/work/config', '.gnupg/private-keys-v1.d/A.key', '.oci/config', '.AWS/Config', '.aws',
  ]) assert.ok(isProtectedName(p), p);
});

test('protected names: registry credentials, DB settings and key formats follow the policy categories (B-10)', () => {
  for (const p of [
    '.docker/config.json', 'u/.gem/credentials', '.cargo/credentials.toml', '.cargo/credentials', '.m2/settings.xml', '.m2/settings-security.xml',
    '.terraform.d/credentials.tfrc.json', 'u/.mylogin.cnf', '.pg_service.conf', 'app/.NPMRC', 'keys/app.ppk', 'k.p8', 'db.kdbx', 'certs/ca.der',
    'id_rsa_work', 'id_ed25519_sk', 'app/.env.production', '.ENV',
  ]) assert.ok(isProtectedName(p), p);
});

test('protected names: templates, public keys and look-alike names are not protected (B-10)', () => {
  for (const p of [
    '.env.example', '.env.sample', '.env.template', 'app/.env.example', 'id_rsa.pub', 'keys/id_ed25519.pub', 'id_ed25519_sk.pub',
    'aws/credentials.md', 'docs/.aws.md', 'src/.awsome/x.js', 'kube/config.yaml', '.kube-notes.md', 'docker/config.json',
    '.config/other/x.json', 'src/gcloud/client.js', 'cargo/credentials.rs', 'settings.xml', 'README.md',
  ]) assert.ok(!isProtectedName(p), p);
});

test('wording: no decision reads as an approval or a permission for the AI', () => {
  const t = render(REQ);
  assert.doesNotMatch(t, /APPROVE/);
  assert.match(t, /READY_TO_RESUME：確認が済み、ai-operations の再開に異議がない（承認ではない。AI の権限を広げない。L3 と保護対象は従来どおり）/);
  assert.match(t, /AI が作業を再開できるかは、人ではなく `review.mjs check` が/);
  assert.match(t, /人が行った作業の完了.*判定/);
  const c = run(setup());
  assert.ok(c.limits.some((l) => /not an approval and not an access control/.test(l)));
  assert.ok(c.limits.some((l) => /Ability, identity and independence are not verified/.test(l)));
  assert.ok(c.limits.some((l) => /not proof of identity/.test(l)));
});

test('reviewers: a PM/PL can be the business reviewer; the check does not read job titles', () => {
  const pm = run(setup({ ...REQ, id: 'PRA-2026-904', kind: 'other' }, { ...OK, rank: '梅', technical: '', business: '鈴木（PM、AI の利用経験なし）' }), { id: 'PRA-2026-904' });
  assert.equal(pm.verdict, 'RESUMABLE', JSON.stringify(pm.problems));
  const titleOnly = run(setup(REQ, { ...OK, technical: '' }));
  assert.ok(codes(titleOnly).includes('EXPERTISE_MISSING'), 'a business reviewer alone does not cover the technical role, whatever the title');
  const sec = { ...REQ, id: 'PRA-2026-905', factors: { production: true } };
  const s = setup(sec, { ...OK, rank: '松', independent: true });
  assert.ok(codes(check(s.file, { id: sec.id, operation: sec.operationId, gitInfo: s.gitInfo })).includes('EXPERTISE_MISSING'), 'production needs a security reviewer');
});

test('evaluation-judge records say that choosing the judge is not the evaluation result', () => {
  const t = render({ ...REQ, id: 'PRA-2026-906', kind: 'evaluation-judge' });
  assert.ok(t.includes('判定担当者の**選出**であり、評価の合否の判定ではない'));
  assert.match(t, /HAC の実装者による自己評価を、独立した判定として扱わない/);
  assert.doesNotMatch(render(REQ), /選出/);
});
