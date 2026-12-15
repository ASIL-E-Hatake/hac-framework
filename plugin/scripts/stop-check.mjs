// HAC stop check: a reminder, not an enforcer (fail-open). Any error -> exit 0 with no output.
// Only when the human turned it on during /hac:init (.hac/verify.json has "enabled": true):
// when Claude is about to finish and files changed since the last reminder, block the stop once
// (exit 2) and remind Claude to run the verification commands and report the result.
//
// Safety (HAC policy, B5):
//   - This hook runs no project commands. The commands in .hac/verify.json are only shown;
//     Claude runs them through its normal tools, so permission rules and prompts still apply.
//     A file therefore never grants Claude a way to run commands without approval.
//   - It reads only file names and metadata (git status, size, mtime), never file contents,
//     so protected files are never read or hashed.

import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

export const CONFIG = '.hac/verify.json';
export const CACHE = '.hac/local/stop-check';
const MAX_COMMANDS = 5;

/** Read .hac/verify.json; null when missing, invalid or not enabled. */
export function loadConfig(root) {
  const p = join(root, CONFIG);
  if (!existsSync(p)) return null;
  const c = JSON.parse(readFileSync(p, 'utf8'));
  if (!c || c.enabled !== true) return null;
  const commands = Array.isArray(c.commands) ? c.commands.filter((x) => typeof x === 'string' && x.trim()).slice(0, MAX_COMMANDS) : [];
  return { commands };
}

/** git repositories to check: the root itself, or repos/<name> in a workspace. */
export function repositories(root) {
  if (existsSync(join(root, '.git'))) return [root];
  const r = join(root, 'repos');
  if (!existsSync(r)) return [];
  return readdirSync(r, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(r, d.name, '.git')))
    .map((d) => join(r, d.name));
}

/** Changed paths (names only) per repository, from `git status --porcelain`. */
export function changes(repo, git = gitStatus) {
  return git(repo).split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, ''))
    .filter((f) => !/^\.hac(\/|$)/.test(f)); // .hac/ holds knowledge records, not code
}

function gitStatus(repo) {
  return execFileSync('git', ['-C', repo, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8', timeout: 20000 });
}

/** Fingerprint from names, sizes and modification times only (never contents). */
export function fingerprint(entries) {
  const h = createHash('sha256');
  for (const { repo, file } of entries) {
    let meta = 'gone';
    try { const s = statSync(join(repo, file)); meta = `${s.size}:${s.mtimeMs}`; } catch {}
    h.update(`${repo}\0${file}\0${meta}\n`);
  }
  return h.digest('hex');
}

export function message(count, commands) {
  const cmds = commands.length ? commands.map((c) => `\`${c}\``).join(', ') : 'the verification commands in .hac/project.md (Commands)';
  return `[hac] ${count} file(s) changed since the last check. Before finishing, run verification with hac:test-runner (${cmds}) unless you already did after your last change, and report the commands and results. If verification does not apply (for example, only docs changed), say so in your report. If a verification command was denied earlier in this session (permission rule, prompt or hook), do not run it again in any form or through a subagent; report that verification was denied and not done. This reminder appears once per change.`;
}

/** Decide: { block: boolean, message?, fingerprint? }. */
export function check(root, input = {}, git = gitStatus) {
  if (input.stop_hook_active) return { block: false };
  const cfg = loadConfig(root);
  if (!cfg) return { block: false };
  const entries = repositories(root).flatMap((repo) => changes(repo, git).map((file) => ({ repo, file })));
  if (!entries.length) return { block: false };
  const fp = fingerprint(entries);
  const cache = join(root, CACHE);
  if (existsSync(cache) && readFileSync(cache, 'utf8').trim() === fp) return { block: false };
  return { block: true, message: message(entries.length, cfg.commands), fingerprint: fp };
}

function main() {
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch {}
  const root = resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
  const r = check(root, input);
  if (!r.block) return 0;
  mkdirSync(join(root, '.hac', 'local'), { recursive: true });
  writeFileSync(join(root, CACHE), r.fingerprint);
  process.stderr.write(r.message + '\n');
  return 2;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/stop-check.mjs')) {
  let code = 0;
  try { code = main(); } catch { code = 0; }
  process.exit(code);
}
