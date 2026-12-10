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
