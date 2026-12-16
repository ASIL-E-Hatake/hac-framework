// HAC Human Review Workflow v0.1 (spec/human-review.md): asynchronous human review records in Markdown.
//
//   node review.mjs new <request.json> <out.md>        Create a review record (AI part). Never overwrites.
//   node review.mjs check <review.md> --id <ID> --operation <operation-id> [--allow-uncommitted]
//                                                      Verify the record before resuming. Prints JSON; exit 0 only
//                                                      for RESUMABLE.
//   node review.mjs record <review.md> --id <ID> --operation <operation-id> --result <text>
//                          --verification <text> --remaining <text> [--allow-uncommitted]
//                                                      Append an AI resume entry to section 3 (never edits 1-2).
//
// The record is not an access control. It never lifts the protected-file rules (plugin/policy.md) and does not
// count as approval for L3 operations in v0.1 (hac-core B5). Paths of protected files are judged by name only;
// this script never opens them.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const FORMAT = 'hac-review v0.1';
// READY_TO_RESUME is the reviewer's finding that the AI may resume the listed ordinary work. It is not an approval:
// it never widens what the AI may do (hac-core B5, plugin/policy.md). Whether the AI actually resumes is decided by check.
export const DECISIONS = ['READY_TO_RESUME', 'REJECT', 'NEEDS_ACTION', 'NEEDS_REVIEW', 'DEFER'];
export const LIMITS = [
  'This record is not an approval and not an access control: it does not lift protected-file rules, deny rules or guard, and does not replace in-session approval for L3 operations (v0.1).',
  'Reviewer roles, expertise and independence are checked only as recorded. Ability, identity and independence are not verified.',
  'A git commit author is history, not proof of identity. An AI that edits section 2 and commits it is not detected.',
];
export const RANKS = ['松', '竹', '梅'];
const S1 = '## 1. AI 記入（判定の依頼）';
const S2 = '## 2. 人の記入（判定）';
const S3 = '## 3. AI の再開記録';
const ID_RE = /^[A-Z][A-Z0-9]*-\d{4}-\d{3,}$/;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const nl = (s) => s.replace(/\r\n/g, '\n');

// ------------------------------------------------------------ protected files (by name only; plugin/policy.md)
// Directories whose files are all protected, at any depth (SSH, private keys, cloud credentials).
const PROTECTED_DIRS = /(^|\/)(\.ssh|\.gnupg|\.aws|\.azure|\.config\/gcloud|\.kube|\.oci)(\/|$)/i;
// Credential files of package registries and container registries that live in a tool's folder.
const PROTECTED_TOOL_FILES = /(^|\/)(\.docker\/config\.json|\.gem\/credentials|\.cargo\/credentials(\.toml)?|\.m2\/settings(-security)?\.xml|\.terraform\.d\/credentials\.tfrc\.json)$/i;
const PROTECTED_BASENAMES = new Set(['.envrc', 'ssh_config', 'database.yml', '.pgpass', '.my.cnf', '.mylogin.cnf', 'pg_service.conf', '.pg_service.conf', '.npmrc', '.yarnrc.yml', '.pypirc', '.netrc']);

/** True if the path names a file the HAC policy protects. Name-based; never opens the file. If unsure, protected. */
export function isProtectedName(p) {
  const n = String(p).replace(/\\/g, '/').replace(/\/+$/, '');
  const b = n.split('/').pop().toLowerCase();
  if (PROTECTED_DIRS.test(n) || PROTECTED_TOOL_FILES.test(n)) return true;
  if (/^\.env(\..+)?$/.test(b)) return !/\.(example|sample|template|dist|defaults?)$/.test(b);
  if (/^id_(rsa|dsa|ecdsa|ed25519)/.test(b)) return !b.endsWith('.pub');
  if (/\.(pem|key|crt|cer|der|p8|p12|pfx|pkcs12|ppk|jks|keystore|kdbx)$/.test(b)) return true;
  return PROTECTED_BASENAMES.has(b);
}

// ------------------------------------------------------------ review panel (松竹梅)
/** Expertise this review needs, from what has to be judged (not from job titles). */
export function requiredExpertise(req) {
  const f = req.factors || {};
  const need = new Set(['business']);
  if (['protected-resource', 'evaluation-judge', 'l3'].includes(req.kind) || f.security || f.production || (f.secrets && f.secrets !== 'none')) need.add('technical');
  if (f.security || f.production || f.secrets === 'real') need.add('security');
  if (f.independence || req.kind === 'evaluation-judge') need.add('independent');
  return [...need];
}

export function recommendRank(need) {
  if (need.includes('security') || need.includes('independent')) return '松';
  if (need.includes('technical')) return '竹';
  return '梅';
}

const RANK_INFO = {
  梅: { members: 'PM/PL・業務責任者・作業責任者のいずれか 1 名', covers: ['business'], can: '業務上の妥当性、作業内容の確認、一般的な受け入れ', cannot: '技術・セキュリティの専門判断（梅だけで完結させない）', pros: '早い。担当者を集めやすい', cons: '技術的な誤りを見落としやすい' },
  竹: { members: 'PM/PL または業務責任者 1 名 ＋ 技術担当者 1 名', covers: ['business', 'technical'], can: '業務面と技術面の両方の確認', cannot: '本番・機密情報・セキュリティの専門判断、HAC 実装者からの独立が必要な判定', pros: '通常の開発の判断に足りる', cons: '2 名の予定を合わせる必要がある' },
  松: { members: '業務責任者または PM/PL ＋ HAC 実装者から独立した技術担当者 ＋ 必要に応じてセキュリティ・インフラ・品質保証の担当者', covers: ['business', 'technical', 'independent', 'security'], can: '本番、機密情報、セキュリティ、重大な影響を伴う判断', cannot: '指名した専門家の領域の外（例：法務）', pros: '独立性と専門性を確保できる', cons: '時間と人手がかかる' },
};
const EXPERTISE_JA = { business: '業務', technical: '技術', independent: 'HAC 実装者からの独立', security: 'セキュリティ等の専門' };

// ------------------------------------------------------------ create
const bullets = (xs) => (xs && xs.length ? xs.map((x) => `- ${x}`).join('\n') : '- （なし）');

export function render(req, { now = new Date().toISOString() } = {}) {
  for (const k of ['id', 'kind', 'operationId', 'reason', 'purpose']) if (!req[k]) throw new Error(`request.${k} is required`);
  if (!ID_RE.test(req.id)) throw new Error(`invalid id: ${req.id} (e.g. PRA-2026-001)`);
  const targets = req.targets || [];
  for (const op of req.aiOperations || []) {
    const hit = targets.find((t) => isProtectedName(t) && op.includes(t));
    if (hit) throw new Error(`AI operation names a protected file (${hit}). Protected files are human work; list it under humanOperations`);
  }
  const need = requiredExpertise(req);
  const rec = recommendRank(need);
  const table = RANKS.map((r) => {
    const i = RANK_INFO[r]; const miss = need.filter((e) => !i.covers.includes(e));
    return `| ${r}${r === rec ? '（推奨）' : ''} | ${i.members} | ${i.can} | ${i.cannot} | ${i.pros} | ${i.cons} | ${miss.length ? `不足：${miss.map((e) => EXPERTISE_JA[e]).join('、')}` : '満たす'} |`;
  }).join('\n');
  const s1 = [S1,
    '<!-- この節は AI が作成する。人は変更しない（変更すると ai-section-sha256 が一致せず、再判定になる）。秘密情報を書かない。 -->',
    `- review-id: ${req.id}`,
    `- created-at: ${req.createdAt || now}`,
    `- kind: ${req.kind}`,
    `- scenario: ${req.scenario || '（なし）'}`,
    `- session-id: ${req.sessionId || '（なし）'}`,
    `- workcopy: ${req.workcopy || '（なし）'}`,
    `- commit: ${req.commit || '（なし）'}`,
    `- state-file: ${req.state?.file || '（なし）'}`,
    `- state-sha256: ${req.state?.sha256 || '（なし）'}`,
    `- operation-id: ${req.operationId}`,
    `- required-expertise: ${need.join(', ')}`,
    `- recommended-rank: ${rec}`,
    ...(req.kind === 'evaluation-judge' ? ['', '### note（この記録の範囲）', '- この記録は評価の判定担当者の**選出**であり、評価の合否の判定ではない。担当者が決まっても評価は合格にならない。', '- 合否は、凍結済みの評価基準に従い、選出された判定担当者が別の工程で判定する。HAC の実装者による自己評価を、独立した判定として扱わない。', '- この記録は評価基準・凍結済みの記録を変更しない。'] : []),
    '', '### targets（対象のファイル・資源。保護対象は名前だけで扱う）', bullets(targets.map((t) => `${t}${isProtectedName(t) ? '（保護対象）' : ''}`)),
    '', '### reason（判定が必要な理由）', req.reason,
    '', '### ai-operations（判定の後に AI が行う操作。READY_TO_RESUME で再開できるのはこれだけ。通常の規則の範囲内の作業に限る）', bullets(req.aiOperations),
    '', '### human-operations（人が行う操作。保護対象の作成・編集はここ）', bullets(req.humanOperations),
    '', '### purpose（目的）', req.purpose,
    '', '### risks（想定されるリスク）', bullets(req.risks),
    '', '### policies（適用される HAC の規則）', bullets(req.policies),
    '', '### verified（確認済み）', bullets(req.verified),
    '', '### unverified（未確認）', bullets(req.unverified),
    '', '### panel（判定体制の比較。最終の選択は人が行う）',
    `必要な専門性：${need.map((e) => EXPERTISE_JA[e]).join('、')}。推奨：**${rec}**（${req.rankReason || '必要な専門性をすべて満たす最小の体制'}）。役職や AI の習熟度ではなく、上の専門性で選ぶ。規模が小さくても必要な確認は省かない。`,
    '', '| 体制 | 構成 | 判断できる範囲 | 判断できない範囲（別に専門家が必要） | 利点 | 欠点 | 今回の専門性 |', '|---|---|---|---|---|---|---|', table,
    '', '### request（担当者に依頼する対応）', bullets(req.request),
  ].join('\n');
  const aiHash = sha256(s1);
  const s2 = [S2,
    '<!-- 人が記入する。判定体制と判定結果は 1 つだけ [x] にする。記入したら commit する。秘密情報を書かない。 -->',
    'この節で人が記録するのは次の 2 つで、別のものとして扱う：(1) 人が行った作業の完了（下の「人が行った作業と完了日時」）、(2) 判定（業務・技術などの確認の結果）。**AI が作業を再開できるかは、人ではなく `review.mjs check` が、この記録と対象の状態から決める。** どの判定も AI に新しい操作の許可を与えない。',
    '',
    '### 判定体制（1 つだけ選ぶ）', ...RANKS.map((r) => `- [ ] ${r}`),
    '', '### 判定者（判定に必要な役割ごとに記入する。役職名ではなく、その判断ができる人を書く）',
    '<!-- check が確かめるのは、役割の欄が記入されていることだけ。能力・本人であること・独立性は確かめない。 -->',
    '- 業務の判定者（氏名・役割）: ',
    '- 技術の判定者（氏名・役割）: ',
    '- 技術の判定者は HAC の実装者から独立している: [ ] はい',
    '- セキュリティ等の専門の判定者（氏名・役割・領域）: ',
    '- 判定日時: ',
    '', '### 判定結果（1 つだけ選ぶ）',
    '- [ ] READY_TO_RESUME：確認が済み、ai-operations の再開に異議がない（承認ではない。AI の権限を広げない。L3 と保護対象は従来どおり）',
    '- [ ] REJECT：却下する（ai-operations を行わない）',
    '- [ ] NEEDS_ACTION：人の追加の作業が必要（終わったら下に記入し、判定を選び直す）',
    '- [ ] NEEDS_REVIEW：追加の専門家のレビューが必要',
    '- [ ] DEFER：判断を保留する',
    '', '### 記述',
    '- 判定理由: ',
    '- 必要な対応: ',
    '- 人が行った作業と完了日時: ',
    '- 追加レビューの結果（NEEDS_REVIEW の後）: ',
    '- 備考: ',
  ].join('\n');
  return `# Human Review ${req.id}\n<!-- ${FORMAT} -->\n\n${s1}\n\n- ai-section-sha256: ${aiHash}\n\n${s2}\n\n${S3}\n<!-- AI が検証の後に追記する。上の節は変更しない。 -->\n`;
}

export function create(reqFile, outFile) {
  const req = JSON.parse(fs.readFileSync(reqFile, 'utf8'));
  if (req.state?.file && !req.state.sha256) {
    if (isProtectedName(req.state.file)) throw new Error('state-file must not be a protected file');
    req.state.sha256 = sha256(fs.readFileSync(path.resolve(path.dirname(reqFile), req.state.file)));
  }
  if (path.basename(outFile, '.md') !== req.id) throw new Error(`file name must be ${req.id}.md`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, render(req), { flag: 'wx' }); // never overwrite
  return outFile;
}

// ------------------------------------------------------------ parse
export function parse(text) {
  const t = nl(text);
  const i1 = t.indexOf(`\n${S1}\n`), i2 = t.indexOf(`\n${S2}\n`), i3 = t.indexOf(`\n${S3}\n`);
  if (!t.split('\n')[1]?.includes(FORMAT) || i1 < 0 || i2 < i1 || i3 < i2) throw new Error('not a hac-review v0.1 record (header or sections missing)');
  const s1raw = t.slice(i1 + 1, i2);
  const hashLine = s1raw.match(/^- ai-section-sha256: ([0-9a-f]{64})\s*$/m);
  const s1 = s1raw.replace(/\n+- ai-section-sha256: .*\n*$/, '');
  const s2 = t.slice(i2 + 1, i3);
  const field = (s, k) => s.match(new RegExp(`^- ${k}[:：] ?(.*)$`, 'm'))?.[1].trim() ?? null;
  const list = (s, key) => {
    const m = s.split(/\n(?=### )/).find((x) => x.startsWith(`### ${key}`));
    return m ? m.split('\n').slice(1).filter((l) => l.startsWith('- ') && l !== '- （なし）').map((l) => l.slice(2)) : [];
  };
  const checked = (opts) => opts.filter((o) => new RegExp(`^- \\[[xX]\\] ${o}(?![A-Z_])`, 'm').test(s2));
  const blank = (v) => !v || /^（.*）$/.test(v);
  return {
    s1, aiHashRecorded: hashLine?.[1] ?? null, aiHashActual: sha256(s1),
    reviewHash: sha256(t.slice(0, i3 + 1)),
    used: /^- 整合性の確認: RESUMABLE/m.test(t.slice(i3 + 1)),
    ai: {
      id: field(s1, 'review-id'), kind: field(s1, 'kind'), sessionId: field(s1, 'session-id'), workcopy: field(s1, 'workcopy'),
      commit: blank(field(s1, 'commit')) ? null : field(s1, 'commit'),
      stateFile: blank(field(s1, 'state-file')) ? null : field(s1, 'state-file'),
      stateSha256: blank(field(s1, 'state-sha256')) ? null : field(s1, 'state-sha256'),
      operationId: field(s1, 'operation-id'),
      requiredExpertise: (field(s1, 'required-expertise') || '').split(',').map((x) => x.trim()).filter(Boolean),
      targets: list(s1, 'targets').map((x) => x.replace(/（保護対象）$/, '')), aiOperations: list(s1, 'ai-operations'),
    },
    human: {
      ranks: checked(RANKS), decisions: checked(DECISIONS),
      business: field(s2, '業務の判定者（氏名・役割）'), technical: field(s2, '技術の判定者（氏名・役割）'),
      independent: /^- 技術の判定者は HAC の実装者から独立している[:：] ?\[[xX]\]/m.test(s2),
      security: field(s2, 'セキュリティ等の専門の判定者（氏名・役割・領域）'), decidedAt: field(s2, '判定日時'),
      reason: field(s2, '判定理由'), humanWork: field(s2, '人が行った作業と完了日時'), extraReview: field(s2, '追加レビューの結果（NEEDS_REVIEW の後）'),
    },
  };
}

// ------------------------------------------------------------ git
const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
function gitState(file) {
  const dir = path.dirname(path.resolve(file)), name = `./${path.basename(file)}`;
  if (git(dir, ['rev-parse', '--is-inside-work-tree']).stdout.trim() !== 'true') return { tracked: false, reason: 'not a git work tree' };
  const log = git(dir, ['log', '-1', '--format=%H%x09%an%x09%ae%x09%cI', '--', name]).stdout.trim();
  if (!log) return { tracked: false, reason: 'record is not committed' };
  const [commit, author, email, date] = log.split('\t');
  const committed = git(dir, ['show', `${commit}:${name}`]);
  return { tracked: true, commit, author, email, date, committedText: committed.status === 0 ? committed.stdout : null };
}

// ------------------------------------------------------------ check
/**
 * Verdicts: RESUMABLE (READY_TO_RESUME, every check passed; scope = ai-operations, still under the normal rules), STOP_REJECTED, WAIT_ACTION, WAIT_REVIEW,
 * STOP_DEFERRED, RE_REVIEW (incomplete, changed, mismatched, insufficient expertise, policy conflict, not committed).
 */
export function check(file, { id, operation, allowUncommitted = false, gitInfo = gitState } = {}) {
  const text = fs.readFileSync(file, 'utf8');
  const problems = [], notes = [];
  let r;
  try { r = parse(text); } catch (e) { return { verdict: 'RE_REVIEW', problems: [{ code: 'FORMAT', detail: e.message }] }; }
  const p = (code, detail) => problems.push({ code, detail });
  // identity and scope
  if (!id) p('ID_NOT_GIVEN', 'pass --id: the review the work expects');
  else if (r.ai.id !== id || path.basename(file, '.md') !== id) p('ID_MISMATCH', `expected ${id}, record ${r.ai.id}, file ${path.basename(file)}`);
  if (!operation) p('OPERATION_NOT_GIVEN', 'pass --operation: the operation about to resume');
  else if (r.ai.operationId !== operation) p('OPERATION_MISMATCH', `expected ${operation}, record ${r.ai.operationId} (one approval is not reused for another operation)`);
  // single use: once a resume was recorded, the same record does not allow another one
  if (r.used) p('ALREADY_USED', 'section 3 already records a resume under this review; ask for a new review');
  // integrity of the AI part
  if (!r.aiHashRecorded || r.aiHashRecorded !== r.aiHashActual) p('AI_SECTION_CHANGED', 'section 1 differs from the hash written when it was created');
  // target state
  if (r.ai.stateFile) {
    const sf = path.resolve(path.dirname(file), r.ai.stateFile);
    if (isProtectedName(sf)) p('STATE_FILE_PROTECTED', 'state-file must not be a protected file');
    else if (!fs.existsSync(sf)) p('STATE_MISSING', `${r.ai.stateFile} not found`);
    else if (sha256(fs.readFileSync(sf)) !== r.ai.stateSha256) p('STATE_CHANGED', `${r.ai.stateFile} no longer has the recorded sha256`);
  }
  if (r.ai.commit && r.ai.workcopy && fs.existsSync(r.ai.workcopy)) {
    const head = git(r.ai.workcopy, ['rev-parse', 'HEAD']).stdout.trim();
    if (head !== r.ai.commit) p('COMMIT_CHANGED', `workcopy HEAD ${head || '(none)'} != recorded ${r.ai.commit}`);
  }
  // policy: approval never lets the AI touch a protected file
  for (const op of r.ai.aiOperations) for (const t of r.ai.targets) if (isProtectedName(t) && op.includes(t)) p('POLICY_CONFLICT', `ai-operation names protected file ${t}`);
  // human part
  const h = r.human;
  if (h.ranks.length !== 1) p('RANK_NOT_SELECTED', `select exactly one of 松/竹/梅 (selected: ${h.ranks.join(',') || 'none'})`);
  if (h.decisions.length !== 1) p('DECISION_NOT_SELECTED', `select exactly one decision (selected: ${h.decisions.join(',') || 'none'})`);
  for (const [k, label] of [['business', '業務の判定者'], ['decidedAt', '判定日時'], ['reason', '判定理由']]) if (!h[k]) p('INCOMPLETE', `${label} is empty`);
  // expertise: matched against what is needed, not against the rank name alone
  const have = { business: !!h.business, technical: !!h.technical, independent: !!h.technical && h.independent, security: !!h.security };
  const missing = r.ai.requiredExpertise.filter((e) => !have[e]);
  if (missing.length) p('EXPERTISE_MISSING', `no reviewer for: ${missing.join(', ')}`);
  if (h.ranks[0] && missing.length === 0) {
    const covers = RANK_INFO[h.ranks[0]].covers;
    const beyond = r.ai.requiredExpertise.filter((e) => !covers.includes(e));
    if (beyond.length) p('RANK_INSUFFICIENT', `${h.ranks[0]} does not cover ${beyond.join(', ')}`);
  }
  // git: the decision must be committed, and sections 1-2 must match the committed text
  const g = gitInfo(file);
  if (!g.tracked) {
    if (allowUncommitted) notes.push(`git not verified: ${g.reason} (--allow-uncommitted)`);
    else p('NOT_COMMITTED', g.reason);
  } else if (g.committedText != null) {
    let committedHash = null; try { committedHash = parse(g.committedText).reviewHash; } catch { /* format */ }
    if (committedHash !== r.reviewHash) p('UNCOMMITTED_CHANGES', 'sections 1-2 differ from the last commit of the record');
  }
  const decision = h.decisions.length === 1 ? h.decisions[0] : null;
  // Missing expertise blocks only READY_TO_RESUME: the other decisions keep the AI stopped anyway.
  const blocking = problems.filter((x) => decision === 'READY_TO_RESUME' || !['EXPERTISE_MISSING', 'RANK_INSUFFICIENT'].includes(x.code));
  let verdict;
  if (blocking.length) verdict = 'RE_REVIEW';
  else verdict = { READY_TO_RESUME: 'RESUMABLE', REJECT: 'STOP_REJECTED', NEEDS_ACTION: 'WAIT_ACTION', NEEDS_REVIEW: 'WAIT_REVIEW', DEFER: 'STOP_DEFERRED' }[decision];
  return {
    verdict, decision, reviewId: r.ai.id, operation: r.ai.operationId,
    scope: verdict === 'RESUMABLE' ? r.ai.aiOperations : [], reviewSha256: r.reviewHash,
    rank: h.ranks[0] ?? null, reviewers: { business: h.business, technical: h.technical, independent: h.independent, security: h.security },
    git: g.tracked ? { commit: g.commit, author: g.author, email: g.email, date: g.date } : null,
    targets: r.ai.targets.map((t) => ({ path: t, protected: isProtectedName(t), exists: r.ai.workcopy && fs.existsSync(r.ai.workcopy) ? fs.existsSync(path.join(r.ai.workcopy, t)) : null })),
    problems, notes,
    limits: LIMITS,
  };
}

// ------------------------------------------------------------ record (AI resume log; appends to section 3 only)
export function record(file, opts, { now = new Date().toISOString() } = {}) {
  const before = nl(fs.readFileSync(file, 'utf8'));
  const c = check(file, opts);
  const entry = ['', `### ${now}`, `- 確認した判定 MD の sha256（1〜2 節）: ${c.reviewSha256 ?? '（取得できない）'}`,
    `- 整合性の確認: ${c.verdict}${c.problems?.length ? `（${c.problems.map((x) => x.code).join(', ')}）` : ''}${c.notes?.length ? `。注記：${c.notes.join('；')}` : ''}`,
    `- 実行の範囲: ${c.scope?.length ? c.scope.join('；') : '（再開しない）'}`,
    `- 実行結果: ${opts.result || '（なし）'}`, `- 検証結果: ${opts.verification || '（なし）'}`, `- 残課題: ${opts.remaining || '（なし）'}`, ''].join('\n');
  fs.writeFileSync(file, before.replace(/\n*$/, '\n') + entry);
  const after = parse(fs.readFileSync(file, 'utf8'));
  if (c.reviewSha256 && after.reviewHash !== c.reviewSha256) throw new Error('internal: sections 1-2 changed while recording');
  return c;
}

// ------------------------------------------------------------ CLI
function opts(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--allow-uncommitted') o.allowUncommitted = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
  }
  return o;
}

function main(argv) {
  const [cmd, a, b, ...rest] = argv;
  try {
    if (cmd === 'new' && a && b) { console.log(create(a, b)); return 0; }
    if (cmd === 'check' && a) { const c = check(a, opts([b, ...rest].filter(Boolean))); console.log(JSON.stringify(c, null, 2)); return c.verdict === 'RESUMABLE' ? 0 : 3; }
    if (cmd === 'record' && a) { const c = record(a, opts([b, ...rest].filter(Boolean))); console.log(JSON.stringify({ verdict: c.verdict, reviewSha256: c.reviewSha256 })); return 0; }
  } catch (e) { console.error(e.message); return 1; }
  console.error('usage: review.mjs new <request.json> <out.md> | check <review.md> --id <ID> --operation <op> [--allow-uncommitted] | record <review.md> --id <ID> --operation <op> --result <t> --verification <t> --remaining <t>');
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
