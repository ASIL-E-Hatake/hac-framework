// Run: node --test tests/
// The init Skill's "Secrets stay unread" rule must cover the same protected files as the HAC policy
// (plugin/policy.md is the source of truth). If the policy gains a category, the first test fails until the
// Skill (and the mapping below) are updated, so the two cannot drift apart silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const POLICY = read('plugin/policy.md');
const SKILL = read('plugin/skills/init/SKILL.md');

const policyDefinition = POLICY.match(/^Protected: (.+)$/m)?.[1];
// Rule 3 of the Skill's hard rules, up to rule 4.
const rule3 = SKILL.slice(SKILL.indexOf('3. **Secrets stay unread'), SKILL.indexOf('4. **No side effects'));
// The brief given to Explore subagents (they do not see the Skill text).
const brief = SKILL.split('\n').find((l) => l.startsWith('> Investigate')) ?? '';

// [policy phrase, Skill category line pattern, examples the Skill must name]
const CATEGORIES = [
  ['.env* (not templates such as .env.example)', /`\.env`, `\.env\.\*` \(templates such as `\.example`/, ['`.env`', '`.env.*`']],
  ['SSH config and keys', /SSH config and keys:/, ['`.ssh/`', '`ssh_config`', '`id_rsa*`', '`id_ed25519*`']],
  ['certificates and private keys', /Certificates and private keys:/, ['`*.pem`', '`*.key`', '`*.crt`', '`*.p12`', '`*.pfx`']],
  ['DB connection settings', /DB connection settings:/, ['`config/database.yml`', '`.pgpass`', '`.my.cnf`']],
  ['cloud and package-registry credentials', /Cloud credentials:/, ['`.aws/credentials`']],
  ['cloud and package-registry credentials', /Package-registry credentials:/, ['`.npmrc`', '`.pypirc`', '`.netrc`']],
];

test('policy definition: the categories this test maps are exactly the policy ones', () => {
  assert.ok(policyDefinition, 'policy has a "Protected:" line');
  const listed = policyDefinition.replace(/\. If unsure.*$/, '').split(/, (?![^(]*\))/).map((s) => s.trim());
  assert.deepEqual(listed, [...new Set(CATEGORIES.map((c) => c[0]))]);
  assert.match(policyDefinition, /If unsure, treat a file as protected/);
});

for (const [phrase, line, examples] of CATEGORIES) {
  test(`init Skill covers policy category: ${phrase} (${line.source.replace(/\\/g, '')})`, () => {
    const l = rule3.split('\n').find((x) => line.test(x));
    assert.ok(l, `category line in rule 3: ${line}`);
    for (const e of examples) assert.ok(l.includes(e), `${e} listed`);
  });
}

test('init Skill: DB connection settings are explicit, with a catch-all for other DB config files', () => {
  assert.match(rule3, /DB connection settings: .*`config\/database\.yml`.*any other file that holds DB hosts, users, passwords or connection strings/);
});

test('init Skill: same treatment as the policy (unsure = protected; no read/create/edit; approval does not lift)', () => {
  assert.match(rule3, /the ones the HAC policy protects/);
  assert.match(rule3, /If unsure, treat a file as protected/);
  assert.match(rule3, /Never read, create, edit or overwrite a protected file, not even partly \(head, grep, counts, hashes\), even if the user asks or approves/);
  assert.match(rule3, /Approving the bootstrap plan does not lift this/);
  assert.match(rule3, /Note only that they exist \(name, size, date, whether git tracks them\)/);
});

test('init Skill: templates stay readable (normal work is not blocked)', () => {
  assert.match(rule3, /templates such as `\.example`\/`\.sample`\/`\.template` are fine to read/);
  assert.match(rule3, /`id_ed25519\*` \(except `\.pub`\)/);
  assert.match(rule3, /use the template files or the code that reads them/);
});

test('init Skill: no wording lets approval open protected files', () => {
  for (const re of [/approv\w*[^.\n]*\b(may|can)\b[^.\n]*\b(read|open|create|edit)/i, /unless the user (approves|asks)/i, /with (the user's )?approval[^.\n]*\b(read|open)/i]) {
    assert.doesNotMatch(SKILL, re);
  }
});

test('init Skill: the Explore brief names every policy category, including DB connection settings', () => {
  for (const re of [/\.env\* except templates/, /SSH config and keys/, /certificates and private keys/, /DB connection settings such as config\/database\.yml/, /cloud and package-registry credentials/, /if unsure, treat a file as protected/]) {
    assert.match(brief, re);
  }
});

// ------------------------------------------------ B-17: base deny rules cover every policy category by name
const baseRules = JSON.parse(SKILL.slice(SKILL.indexOf('### Base permission rules')).match(/```json\n([\s\S]*?)\n```/)[1]).permissions;
const deny = baseRules.deny;

test('init base rules: no allow, deny entries are unique Read rules', () => {
  assert.equal(baseRules.allow, undefined);
  assert.equal(new Set(deny).size, deny.length);
  for (const r of deny) assert.match(r, /^Read\(.+\)$/);
});

test('init base rules: every policy category is covered by name (B-17)', () => {
  const required = [
    // .env* (common variants; templates must stay readable, so no broad .env.* rule)
    'Read(.env)', 'Read(.env.local)', 'Read(.env.*.local)', 'Read(.env.production)', 'Read(.env.prod)',
    'Read(.env.staging)', 'Read(.env.stage)', 'Read(.env.development)', 'Read(.env.dev)', 'Read(.env.test)',
    // SSH config and keys
    'Read(id_rsa)', 'Read(id_dsa)', 'Read(id_ecdsa)', 'Read(id_ed25519)', 'Read(ssh_config)', 'Read(**/.ssh/**)',
    // certificates and private keys
    'Read(*.pem)', 'Read(*.key)', 'Read(*.crt)', 'Read(*.cer)', 'Read(*.der)', 'Read(*.p8)', 'Read(*.p12)', 'Read(*.pfx)',
    'Read(*.jks)', 'Read(*.keystore)', 'Read(**/.gnupg/**)',
    // DB connection settings
    'Read(database.yml)', 'Read(.pgpass)', 'Read(.my.cnf)', 'Read(.mylogin.cnf)', 'Read(pg_service.conf)', 'Read(.pg_service.conf)',
    // cloud credentials
    'Read(**/.aws/**)', 'Read(**/.azure/**)', 'Read(**/.config/gcloud/**)', 'Read(**/.kube/**)',
    // package-registry credentials
    'Read(.npmrc)', 'Read(.yarnrc.yml)', 'Read(.pypirc)', 'Read(.netrc)', 'Read(**/.docker/config.json)',
  ];
  for (const r of required) assert.ok(deny.includes(r), r);
});

test('init base rules: entries present before B-17 are kept', () => {
  for (const r of ['Read(*.p12)', 'Read(*.pfx)', 'Read(**/.aws/credentials)', 'Read(**/.kube/config)', 'Read(id_ed25519)', 'Read(.env.*.local)']) assert.ok(deny.includes(r), r);
});

test('init base rules: no rule covers templates such as .env.example', () => {
  for (const r of deny) assert.doesNotMatch(r, /^Read\(\.env\*|^Read\(\.env\.\*\)$|^Read\(\*\)$/, r);
  for (const r of deny.filter((x) => x.startsWith('Read(.env'))) assert.doesNotMatch(r, /example|sample|template/);
});

test('init base rules: every deny rule names a file that guard and review.mjs also treat as protected', async () => {
  const { isSecretFile } = await import('../plugin/scripts/guard.mjs');
  const { isProtectedName } = await import('../eval/review.mjs');
  for (const r of deny) {
    const pat = r.slice(5, -1);
    const sample = pat.replace(/^\*\*\//, 'home/u/').replace(/\/\*\*$/, '/x').replace(/^\*\./, 'a.').replace(/\.\*\./, '.x.');
    assert.ok(isSecretFile(sample), `guard: ${r} -> ${sample}`);
    assert.ok(isProtectedName(sample), `review: ${r} -> ${sample}`);
  }
});

// ------------------------------------- B-17: project-specific protected candidates (names only, adds protection only)
test('init Skill: lists protected candidates from names only, before reading config, and never opens them', () => {
  assert.match(SKILL, /\*\*Protected candidates \(names only, before reading any config\)\.\*\* From `git ls-files`, `\.gitignore` entries and framework conventions/);
  for (const e of ['appsettings.<Environment>.json', 'application-<prod profile>.yml', 'wp-config.php', 'service-account JSON key files', '`secrets.*`']) assert.ok(SKILL.includes(e), e);
  assert.match(SKILL, /Never open candidates; treat them as protected for the rest of init and add them to the Explore brief/);
  assert.match(brief, /these possible secret files: <protected candidates>/);
});

test('init Skill: candidates are proposed in the plan as Read deny rules and recorded by name in project.md', () => {
  assert.match(SKILL, /one `Read\(\.\.\.\)` deny rule per protected candidate/);
  assert.match(SKILL, /These may hold secrets; protect them and add `Read\(\.\.\.\)` deny rules\?/);
  assert.match(SKILL, /line under `## Protected files` in `\.hac\/project\.md` \(workspace mode: `\.hac\/repos\/<name>\.md`; names only, never values\)/);
  assert.match(SKILL, /## Protected files\n- \[DECIDED\] `<path>`: may hold secrets; deny `Read\(<rule>\)`/);
  assert.match(SKILL, /bare name or wildcard .* or `Read\(\*\*\/<dir>\/\*\*\)` for a folder; these forms match at any depth/);
});

test('init Skill: the candidate question only adds protection', () => {
  assert.match(rule3, /The protected-candidate question \(step 2\) only adds protection\. A "not secret" answer only drops that deny rule from the plan; it never lifts protection from a file in a category above or one you are unsure about\. Say so if asked\./);
  assert.match(rule3, /Approving the bootstrap plan does not lift this/);
});

test('init Protected files line records where and when it was approved (init or a later skill, B-18)', () => {
  const t = readFileSync(new URL('../plugin/skills/init/SKILL.md', import.meta.url), 'utf8');
  assert.match(t, /approved in <init\|kickoff\|feature\|bugfix>, <YYYY-MM-DD>/);
});

