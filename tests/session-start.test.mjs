// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  parseSections, stateDigest, openConflicts, formatVersion, normPath, unsavedEdits, previousTranscript, MAX_STATE_CHARS,
} from '../plugin/scripts/session-start.mjs';

const SCRIPT = join(resolve(import.meta.dirname, '../plugin/scripts'), 'session-start.mjs');
const run = (input) => spawnSync(process.execPath, [SCRIPT], {
  input: typeof input === 'string' ? input : JSON.stringify(input),
  encoding: 'utf8',
  env: { ...process.env, CLAUDE_PROJECT_DIR: '' },
});
const ctxOf = (r) => (r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : '');

function project({ init = true, state, status, projectMd } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'hac-'));
  if (init) {
    mkdirSync(join(root, '.hac', 'local'), { recursive: true });
    if (state) writeFileSync(join(root, '.hac', 'local', 'state.md'), state);
    if (status) writeFileSync(join(root, '.hac', 'status.md'), status);
    if (projectMd) writeFileSync(join(root, '.hac', 'project.md'), projectMd);
  }
  return root;
}
const toolUse = (name, file_path, cwd) => JSON.stringify({ type: 'assistant', ...(cwd ? { cwd } : {}), message: { content: [{ type: 'tool_use', name, input: { file_path } }] } });

// ------------------------------------------------------------ .hac presence
test('no .hac/: one-line hint only, no policy', () => {
  const ctx = ctxOf(run({ source: 'startup', cwd: project({ init: false }) }));
  assert.match(ctx, /\/hac:init/);
  assert.doesNotMatch(ctx, /HAC policy/);
  assert.ok(ctx.length < 300);
});
test('.hac/ without state.md: policy only, no state section', () => {
  const ctx = ctxOf(run({ source: 'startup', cwd: project() }));
  assert.match(ctx, /HAC policy/);
  assert.doesNotMatch(ctx, /Personal state/);
  assert.doesNotMatch(ctx, /Open conflicts/);
});
test('garbage input fails open (exit 0)', () => assert.equal(run('{{{').status, 0));
test('null input fails open (exit 0)', () => assert.equal(run('null').status, 0));

// ------------------------------------------------------------------ state
const STATE = '# State\n## Objective\n- 並び替えとCSV出力\n## Done\n- 並び替え完了\n## Next\n- CSV出力\n## Pending confirmation\n- [ASSUMED] UTF-8 BOM付き\n';
test('startup: high-priority sections injected, Done omitted', () => {
  const ctx = ctxOf(run({ source: 'startup', cwd: project({ state: STATE }) }));
  assert.match(ctx, /CSV出力/);
  assert.match(ctx, /Pending confirmation/);
  assert.doesNotMatch(ctx, /並び替え完了/);
});
test('compact: Done is included as low priority', () => {
  const ctx = ctxOf(run({ source: 'compact', cwd: project({ state: STATE }) }));
  assert.match(ctx, /並び替え完了/);
});
test('digest stays within MAX_STATE_CHARS', () => {
  const big = `## Objective\n${'o'.repeat(3000)}\n## Next\n${'n'.repeat(3000)}\n## Pending confirmation\n${'p'.repeat(3000)}\n## Done\n${'d'.repeat(3000)}\n`;
  const d = stateDigest(big, { includeLow: true });
  assert.ok(d.length <= MAX_STATE_CHARS + 10, `length ${d.length}`);
  assert.match(d, /## Objective/); assert.match(d, /## Next/); assert.match(d, /## Pending confirmation/);
  assert.match(d, /truncated/);
});
test('a long Done section never pushes out high-priority sections', () => {
  const md = `## Done\n${'d'.repeat(5000)}\n## Objective\n- goal\n## Next\n- step\n`;
  const d = stateDigest(md, { includeLow: true });
  assert.match(d, /- goal/); assert.match(d, /- step/);
});
test('short sections are kept whole when another is long', () => {
  const md = `## Objective\n- short goal\n## Next\n${'n'.repeat(4000)}\n## Pending confirmation\n- confirm X\n`;
  const d = stateDigest(md);
  assert.match(d, /- short goal/); assert.match(d, /- confirm X/);
});
test('parseSections ignores empty sections', () => {
  assert.deepEqual([...parseSections('## A\n\n## B\n- x\n').keys()], ['B']);
});

// --------------------------------------------------------------- conflicts
test('open conflicts injected; resolved ones skipped', () => {
  const status = '## Conflicts\n- C-001 [CONFLICT] [open] (2026-12-07) 日付形式\n  - docs: ISO\n- C-002 [CONFLICT] [resolved] (2026-12-07) 旧件\n';
  const ctx = ctxOf(run({ source: 'startup', cwd: project({ status }) }));
  assert.match(ctx, /C-001/);
  assert.doesNotMatch(ctx, /C-002/);
  assert.doesNotMatch(ctx, /docs: ISO/); // titles only
});
test('openConflicts accepts the legacy v0.1 draft format too', () => {
  assert.equal(openConflicts('- C-001 (2026-12-07) [open] x').length, 1);
});
test('more than 5 open conflicts are summarized', () => {
  const status = Array.from({ length: 7 }, (_, i) => `- C-00${i + 1} [CONFLICT] [open] t${i}`).join('\n');
  const ctx = ctxOf(run({ source: 'startup', cwd: project({ status }) }));
  assert.match(ctx, /\+2 more/);
});

// ---------------------------------------------------------------- versions
test('formatVersion parses header', () => assert.deepEqual(formatVersion('# P\n<!-- hac v0.1 | updated: x -->'), { major: 0, minor: 1 }));
test('newer major format version -> read-only warning', () => {
  const ctx = ctxOf(run({ source: 'startup', cwd: project({ projectMd: '# P\n<!-- hac v1.0 | updated: 2027-01-01 -->\n' }) }));
  assert.match(ctx, /do not modify anything under \.hac/);
});
test('workspace mode: newer major in .hac/system.md -> read-only warning', () => {
  const root = project();
  writeFileSync(join(root, '.hac', 'system.md'), '# System: S\n<!-- hac v1.0 | updated: 2027-01-01 -->\n');
  const ctx = ctxOf(run({ source: 'startup', cwd: root }));
  assert.match(ctx, /do not modify anything under \.hac/);
});
test('workspace mode: supported .hac/system.md -> policy injected, no warning', () => {
  const root = project();
  writeFileSync(join(root, '.hac', 'system.md'), '# System: S\n<!-- hac v0.3 | updated: x -->\n');
  const ctx = ctxOf(run({ source: 'startup', cwd: root }));
  assert.doesNotMatch(ctx, /format warning/);
  assert.match(ctx, /HAC/);
});
test('supported version -> no warning', () => {
  const ctx = ctxOf(run({ source: 'startup', cwd: project({ projectMd: '# P\n<!-- hac v0.2 | updated: x -->\n' }) }));
  assert.doesNotMatch(ctx, /format warning/);
});

// ------------------------------------------------------------------- paths
test('normPath: Windows paths are case-folded and slash-normalized', () => assert.equal(normPath('C:\\Proj\\A.js'), 'c:/proj/a.js'));
test('normPath: POSIX paths keep case', () => assert.equal(normPath('/Proj/A.js'), '/Proj/A.js'));

// --------------------------------------------------- previous-session detection
test('unsavedEdits counts distinct files after the last state write', () => {
  const t = [toolUse('Edit', '/p/a.js'), toolUse('Write', '/p/.hac/local/state.md'), toolUse('Edit', '/p/b.js'), toolUse('Edit', '/p/c.js'), toolUse('Edit', '/p/c.js')].join('\n');
  assert.equal(unsavedEdits(t, '/p'), 2);
});
test('unsavedEdits: state write after edits resets the count', () => {
  const t = [toolUse('Edit', '/p/a.js'), toolUse('Edit', '/p/b.js'), toolUse('Write', '/p/.hac/local/state.md')].join('\n');
  assert.equal(unsavedEdits(t, '/p'), 0);
});
test('unsavedEdits ignores shared .hac files and other roots', () => {
  const t = [toolUse('Edit', '/p/.hac/status.md'), toolUse('Edit', '/other/x.js')].join('\n');
  assert.equal(unsavedEdits(t, '/p'), 0);
});
test('unsavedEdits: sibling directory with the same prefix is not the project', () => {
  assert.equal(unsavedEdits([toolUse('Edit', '/p2/a.js'), toolUse('Edit', '/p2/b.js')].join('\n'), '/p'), 0);
});
test('unsavedEdits: entries whose cwd is another project are skipped', () => {
  assert.equal(unsavedEdits([toolUse('Edit', '/p/a.js', '/elsewhere'), toolUse('Edit', '/p/b.js', '/elsewhere')].join('\n'), '/p'), 0);
});
test('unsavedEdits: Windows paths with different case/slashes match the root', () => {
  const t = [toolUse('Edit', 'C:\\Proj\\a.js'), toolUse('Edit', 'c:/proj/b.js')].join('\n');
  assert.equal(unsavedEdits(t, 'C:\\proj'), 2);
});
test('unsavedEdits: malformed lines and partial first line are ignored', () => {
  const t = ['{"type":"tool_use" broken', 'not json "tool_use"', toolUse('Edit', '/p/a.js'), toolUse('Edit', '/p/b.js')].join('\n');
  assert.equal(unsavedEdits(t, '/p'), 2);
});

function transcripts(files) {
  const dir = mkdtempSync(join(tmpdir(), 'hac-tr-'));
  let t = Date.now() / 1000 - 1000;
  for (const [name, body] of files) {
    writeFileSync(join(dir, name), body);
    utimesSync(join(dir, name), t, t); t += 10;
  }
  return dir;
}
test('previousTranscript excludes the current transcript and session id', () => {
  const dir = transcripts([['old.jsonl', ''], ['sid-1.jsonl', ''], ['cur.jsonl', '']]);
  assert.equal(previousTranscript(join(dir, 'cur.jsonl'), 'sid-1').replace(/\\/g, '/').split('/').pop(), 'old.jsonl');
});
test('previousTranscript ignores subagent directories', () => {
  const dir = transcripts([['old.jsonl', '']]);
  mkdirSync(join(dir, 'sid-x', 'subagents'), { recursive: true });
  mkdirSync(join(dir, 'fake.jsonl')); // a directory that looks like a transcript
  const cur = join(dir, 'cur.jsonl'); writeFileSync(cur, '');
  assert.equal(previousTranscript(cur, 'cur').replace(/\\/g, '/').split('/').pop(), 'old.jsonl');
});
test('previousTranscript: missing directory returns null', () => assert.equal(previousTranscript('/nonexistent/x/cur.jsonl'), null));

test('startup: soft, approximate notice when previous session edited files', () => {
  const root = project();
  const dir = transcripts([['prev.jsonl', [toolUse('Edit', join(root, 'a.js')), toolUse('Edit', join(root, 'b.js'))].join('\n')]]);
  const cur = join(dir, 'cur.jsonl'); writeFileSync(cur, '');
  const ctx = ctxOf(run({ source: 'startup', cwd: root, transcript_path: cur, session_id: 'cur' }));
  assert.match(ctx, /Possible handover gap \(approximate\)/);
  assert.match(ctx, /may pick up a parallel session/);
});
test('resume: no previous-session check', () => {
  const root = project();
  const dir = transcripts([['prev.jsonl', [toolUse('Edit', join(root, 'a.js')), toolUse('Edit', join(root, 'b.js'))].join('\n')]]);
  const cur = join(dir, 'cur.jsonl'); writeFileSync(cur, '');
  assert.doesNotMatch(ctxOf(run({ source: 'resume', cwd: root, transcript_path: cur })), /handover gap/);
});
test('startup: a single edited file does not trigger the notice', () => {
  const root = project();
  const dir = transcripts([['prev.jsonl', toolUse('Edit', join(root, 'a.js'))]]);
  const cur = join(dir, 'cur.jsonl'); writeFileSync(cur, '');
  assert.doesNotMatch(ctxOf(run({ source: 'startup', cwd: root, transcript_path: cur })), /handover gap/);
});
test('startup: unreadable transcript path is ignored (fail-open)', () => {
  const r = run({ source: 'startup', cwd: project(), transcript_path: '/no/such/dir/cur.jsonl' });
  assert.equal(r.status, 0);
  assert.match(ctxOf(r), /HAC policy/);
});
