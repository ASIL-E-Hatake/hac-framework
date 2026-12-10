// HAC session start: convenience aid (fail-open). Any error -> exit 0 with no output.
// Injects, only in projects with .hac/:
//   - the HAC policy (plugin/policy.md)
//   - a digest of the personal state (.hac/local/state.md), by section priority
//   - titles of open conflicts (.hac/status.md)
//   - a warning if the .hac/ data format is newer than this plugin supports
//   - on startup: a soft, approximate notice if the most recent other session in this
//     project seems to have edited files after its last state.md update

import { readFileSync, existsSync, readdirSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { join, dirname, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = process.env.CLAUDE_PLUGIN_ROOT || resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SUPPORTED_MAJOR = 0;
export const MAX_STATE_CHARS = 1500;
const MAX_CONFLICTS = 5;
const MAX_TRANSCRIPT_BYTES = 4 * 1024 * 1024; // approximation: older parts of long transcripts are not read
// Section priority: high sections always share the budget first; Done only after compaction.
const HIGH_SECTIONS = ['Objective', 'Next', 'Pending confirmation'];
const LOW_SECTIONS = ['Done'];
const TRUNC = '…(truncated; see .hac/local/state.md)';

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '');

/** Parse "## Heading" sections -> Map(heading -> body lines joined). */
export function parseSections(md) {
  const map = new Map();
  let cur = null;
  for (const line of String(md).split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { cur = h[1]; map.set(cur, []); continue; }
    if (cur && line.trim()) map.get(cur).push(line);
  }
  return new Map([...map].map(([k, v]) => [k, v.join('\n')]).filter(([, v]) => v));
}

/** Water-filling allocation: short sections are kept whole, long ones share what is left. */
function allocate(lengths, budget) {
  const alloc = new Array(lengths.length).fill(0);
  let rest = budget;
  const order = lengths.map((l, i) => [l, i]).sort((a, b) => a[0] - b[0]);
  order.forEach(([len, i], k) => {
    const share = Math.floor(rest / (order.length - k));
    alloc[i] = Math.min(len, share);
    rest -= alloc[i];
  });
  return alloc;
}

/** Build the state digest within MAX_STATE_CHARS, by section priority. */
export function stateDigest(md, { includeLow = false, budget = MAX_STATE_CHARS } = {}) {
  const secs = parseSections(md);
  const pick = (names) => names.filter((n) => secs.has(n)).map((n) => [n, secs.get(n)]);
  const render = (list, b) => {
    const header = (n) => `## ${n}\n`;
    const lens = list.map(([n, body]) => header(n).length + body.length);
    const alloc = allocate(lens, b);
    return list.map(([n, body], i) => {
      const room = alloc[i] - header(n).length;
      const text = body.length <= room ? body : body.slice(0, Math.max(0, room - TRUNC.length)) + TRUNC;
      return header(n) + text;
    });
  };
  const high = pick(HIGH_SECTIONS);
  const out = render(high, budget);
  const used = out.join('\n').length;
  if (includeLow && budget - used > 80) out.push(...render(pick(LOW_SECTIONS), budget - used - 1));
  return out.join('\n');
}

/** Open conflict titles only (first line of each C-xxx item). Resolved ones are skipped. */
export function openConflicts(statusMd) {
  return String(statusMd).split(/\r?\n/)
    .filter((l) => /^-\s*C-\d+/.test(l) && /\[open\]/i.test(l))
    .map((l) => l.trim());
}

/** Returns { major, minor } from the "<!-- hac vX.Y" header, or null. */
export function formatVersion(md) {
  const m = String(md).match(/<!--\s*hac\s+v(\d+)\.(\d+)/i);
  return m ? { major: Number(m[1]), minor: Number(m[2]) } : null;
}

// --------------------------------------------- previous-session detection (approximate)

/** Normalize a path for comparison. Case-folds only Windows-style paths. */
export function normPath(p) {
  const s = String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');
  return /^[A-Za-z]:\//.test(s) ? s.toLowerCase() : s;
}
const under = (p, root) => !root || p === root || p.startsWith(root + '/');

/**
 * Number of distinct project files edited (Edit/Write/MultiEdit/NotebookEdit tool calls)
 * after the last write to .hac/local/state.md. Approximate by design: Bash-made changes are
 * invisible, and entries whose cwd is another project are skipped.
 */
export function unsavedEdits(transcriptText, root) {
  const rootN = normPath(root);
  let edited = new Set();
  for (const line of String(transcriptText).split('\n')) {
    if (!line.includes('"tool_use"')) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry?.cwd && rootN && !under(normPath(entry.cwd), rootN)) continue;
    const content = entry?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (block?.type !== 'tool_use' || !['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(block.name)) continue;
      const p = normPath(block.input?.file_path ?? block.input?.notebook_path);
      if (!p) continue;
      if (p.endsWith('/.hac/local/state.md')) { edited = new Set(); continue; }
      if (p.includes('/.hac/') || !under(p, rootN)) continue;
      edited.add(p);
    }
  }
  return edited.size;
}

/** Most recently modified top-level transcript in the same directory, excluding the current one. */
export function previousTranscript(currentPath, sessionId) {
  if (!currentPath) return null;
  const dir = dirname(currentPath);
  if (!existsSync(dir)) return null;
  const exclude = new Set([basename(currentPath), sessionId ? `${sessionId}.jsonl` : '']);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.jsonl') && !exclude.has(f))
    .map((f) => join(dir, f))
    .filter((f) => { try { return statSync(f).isFile(); } catch { return false; } }) // subagent logs live in subdirectories
    .map((f) => ({ f, t: statSync(f).mtimeMs }))
    .sort((a, b) => b.t - a.t)[0]?.f ?? null;
}

function tail(path) {
  const size = statSync(path).size;
  const len = Math.min(size, MAX_TRANSCRIPT_BYTES);
  const buf = Buffer.alloc(len);
  const fd = openSync(path, 'r');
  try { readSync(fd, buf, 0, len, size - len); } finally { closeSync(fd); }
  return buf.toString('utf8'); // a partial first line is skipped by the JSON parser
}

// ------------------------------------------------------------------------- main

export function buildContext(input, root) {
  const hac = join(root, '.hac');
  if (!existsSync(hac)) {
    return 'HAC plugin is enabled here, but this project is not initialized. If the user wants HAC, suggest running /hac:init. Otherwise ignore this.';
  }
  const parts = [read(join(PLUGIN_ROOT, 'policy.md')).trim()];

  const versions = ['project.md', 'system.md', 'decisions.md', 'status.md'].map((f) => formatVersion(read(join(hac, f)))).filter(Boolean);
  const newest = versions.reduce((a, v) => (v.major > (a?.major ?? -1) ? v : a), null);
  if (newest && newest.major > SUPPORTED_MAJOR) {
    parts.push(`## HAC data format warning\n.hac/ uses format v${newest.major}.${newest.minor}, newer than this plugin supports (v${SUPPORTED_MAJOR}.x). Read the files, but do not modify anything under .hac/. Tell the user once that the HAC plugin should be updated.`);
  }

  const state = read(join(hac, 'local', 'state.md'));
  const digest = stateDigest(state, { includeLow: input.source === 'compact' }).trim();
  if (digest) {
    parts.push(`## Personal state (.hac/local/state.md)\nResume from this only if the user's request continues it; a new request takes priority.\n${digest}`);
  }

  const conflicts = openConflicts(read(join(hac, 'status.md')));
  if (conflicts.length) {
    const more = conflicts.length > MAX_CONFLICTS ? `\n(+${conflicts.length - MAX_CONFLICTS} more in .hac/status.md)` : '';
    parts.push(`## Open conflicts (.hac/status.md)\n${conflicts.slice(0, MAX_CONFLICTS).join('\n')}${more}`);
  }

  if (input.source === 'startup') {
    try {
      const prev = previousTranscript(input.transcript_path, input.session_id);
      const n = prev ? unsavedEdits(tail(prev), root) : 0;
      if (n >= 2) {
        parts.push(`## Possible handover gap (approximate)\nThe most recent other session in this project seems to have edited ${n} files after its last .hac/local/state.md update. This check only sees Edit/Write tool calls and may pick up a parallel session, so it can be wrong. Only if the user's request continues earlier work, check git status and update state.md if needed; otherwise ignore this.`);
      }
    } catch { /* fail-open */ }
  }
  return parts.filter(Boolean).join('\n\n');
}

function main() {
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}') || {}; } catch { /* fail-open */ }
  const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const text = buildContext(input, root);
  if (text) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }));
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/session-start.mjs')) {
  try { main(); } catch { /* fail-open */ }
  process.exit(0);
}
