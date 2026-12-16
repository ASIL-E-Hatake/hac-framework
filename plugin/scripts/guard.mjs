// HAC guard (PreToolUse). A supplementary check layered on top of Claude Code's
// permission rules. It does NOT guarantee safety on its own:
//   - It splits commands with a small quote-aware tokenizer and checks each simple
//     command against a per-command rule table. It is not a full Bash/PowerShell parser.
//   - It only ever returns "ask" (shell) or "deny" (secret writes). It never returns
//     "allow", so it can add friction but never remove an existing permission check.
//   - Internal errors exit 2 with a generic message (blocks the tool call, fail-closed).
//     Crashes before that (e.g. Node missing) are blocked by onFailure: "block".
//   - Reasons never include the matched secret value or the command text.

import { readFileSync } from 'node:fs';

// ---------------------------------------------------------------- tokenizer

/** Split a command line into simple commands: [{ argv: string[], piped: boolean }]. */
export function parseCommands(src, mode = 'bash', depth = 0) {
  const out = [];
  if (typeof src !== 'string' || depth > 4) return out;
  const ps = mode === 'powershell';
  let argv = [];
  let tok = '';
  let inTok = false;
  let q = null;
  let piped = false;

  const pushTok = () => { if (inTok) { argv.push(tok); tok = ''; inTok = false; } };
  const endCmd = (nextPiped) => {
    pushTok();
    if (argv.length) out.push({ argv, piped });
    argv = [];
    piped = nextPiped;
  };
  const nested = (start) => { // parse "$( ... )" body, return index of closing ')'
    let d = 1;
    let sq = null;
    let i = start;
    for (; i < src.length; i++) {
      const c = src[i];
      if (sq) { if (c === sq) sq = null; continue; }
      if (c === "'" || c === '"') { sq = c; continue; }
      if (c === '(') d++;
      else if (c === ')' && --d === 0) break;
    }
    out.push(...parseCommands(src.slice(start, i), mode, depth + 1));
    return i;
  };

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const n = src[i + 1];
    if (q === "'") { if (c === "'") q = null; else tok += c; continue; }
    if (!ps && c === '\\') { tok += n ?? ''; inTok = true; i++; continue; }
    if (ps && c === '`') { tok += n ?? ''; inTok = true; i++; continue; }
    if (c === '$' && n === '(') { i = nested(i + 2); tok += '$()'; inTok = true; continue; }
    if (c === '$' && n === '{') { const j = src.indexOf('}', i); const e = j < 0 ? src.length - 1 : j; tok += src.slice(i, e + 1); inTok = true; i = e; continue; }
    if (!ps && c === '`') {
      const j = src.indexOf('`', i + 1);
      const e = j < 0 ? src.length : j;
      out.push(...parseCommands(src.slice(i + 1, e), mode, depth + 1));
      i = e; inTok = true; continue;
    }
    if (q === '"') { if (c === '"') q = null; else tok += c; continue; }
    if (c === "'" || c === '"') { q = c; inTok = true; continue; }
    if (c === ' ' || c === '\t') { pushTok(); continue; }
    if (c === '\n' || c === '\r' || c === ';') { endCmd(false); continue; }
    if (c === '(' || c === ')') { endCmd(false); continue; }
    if (c === '{' && !inTok) { endCmd(false); continue; }
    if (c === '}' && !tok.includes('{')) { endCmd(false); continue; }
    if (c === '|') { if (n === '|') { endCmd(false); i++; } else endCmd(true); continue; }
    if (c === '&') {
      if (n === '&') { endCmd(false); i++; continue; }
      if (ps) { if (!inTok && argv.length === 0) continue; tok += c; inTok = true; continue; } // call operator
      if (src[i - 1] === '>' || n === '>') { tok += c; inTok = true; continue; } // 2>&1, &>
      endCmd(false); continue; // background
    }
    tok += c; inTok = true;
  }
  endCmd(false);
  return out;
}

const cmdName = (t) => String(t).replace(/\\/g, '/').split('/').pop().toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/, '');
const WRAPPERS = new Set(['sudo', 'doas', 'env', 'command', 'exec', 'nohup', 'time', 'nice', 'ionice', 'stdbuf', 'xargs', 'timeout', 'npx', 'bunx', 'call']);
const WRAPPER_ARG = { sudo: ['-u', '-g', '-C', '-D', '-h'], timeout: ['-s', '-k', '--signal', '--kill-after'], nice: ['-n'], xargs: ['-I', '-n', '-P', '-d', '-L', '-s', '-E'] };

/** Strip env assignments and wrapper commands (sudo, env, npx, xargs, ...). */
export function normalize(argv) {
  let a = [...argv];
  for (let k = 0; k < 8 && a.length; k++) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(a[0])) { a.shift(); continue; }
    const name = cmdName(a[0]);
    if (!WRAPPERS.has(name)) break;
    a.shift();
    while (a.length && (a[0].startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(a[0]))) {
      const o = a.shift();
      if ((WRAPPER_ARG[name] || []).includes(o)) a.shift();
    }
    if (name === 'timeout' && a.length && /^\d/.test(a[0])) a.shift();
  }
  return a;
}

/** Split args into positionals, skipping options (and the value of options listed in withArg). */
function positionals(args, withArg = []) {
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const t = args[i];
    if (t.startsWith('-') && t.length > 1) {
      if (withArg.includes(t) && !t.includes('=')) i++;
    } else pos.push(t);
  }
  return pos;
}
const shortHas = (args, ch) => args.some((t) => /^-[A-Za-z]+$/.test(t) && t.includes(ch));
const has = (args, re) => args.some((t) => re.test(t));
const isDryRun = (args) => has(args, /^--dry-run(=(client|server|true))?$/i) || has(args, /^-whatif$/i);
const riskyPath = (t) => !t.startsWith('-') && (/^(\/|~|[A-Za-z]:)/.test(t) || t.includes('..') || /[*?]/.test(t) || t === '.');

// -------------------------------------------------------------- shell rules

const DOWNLOADERS = new Set(['curl', 'wget', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod', 'start-bitstransfer']);
const INTERPRETERS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'python', 'python3', 'node', 'perl', 'ruby', 'php', 'pwsh', 'powershell', 'source', '.', 'iex', 'invoke-expression']);
const SECRET_READERS = new Set(['cat', 'tac', 'less', 'more', 'head', 'tail', 'grep', 'egrep', 'rg', 'ag', 'sed', 'awk', 'cut', 'strings', 'xxd', 'od', 'hexdump', 'base64', 'type', 'get-content', 'gc', 'select-string', 'sls', 'findstr', 'bat', 'nl', 'scp', 'rsync']);
const DB_CLIENTS = new Set(['psql', 'mysql', 'mariadb', 'sqlite3', 'sqlcmd', 'mongosh', 'mongo', 'duckdb', 'clickhouse-client', 'cockroach']);
const PS_DELETE = new Set(['remove-item', 'ri', 'rm', 'del', 'erase', 'rd', 'rmdir']);

// Protected files by name (plugin/policy.md categories; same as eval/review.mjs isProtectedName). Case-insensitive.
// Directories whose files are all protected, at any depth (SSH, private keys, cloud credentials).
const SECRET_DIRS = /(^|\/)(\.ssh|\.gnupg|\.aws|\.azure|\.config\/gcloud|\.kube|\.oci)(\/|$)/i;
// Credential files of package and container registries that live in a tool's folder.
const SECRET_TOOL_FILES = /(^|\/)(\.docker\/config\.json|\.gem\/credentials|\.cargo\/credentials(\.toml)?|\.m2\/settings(-security)?\.xml|\.terraform\.d\/credentials\.tfrc\.json)$/i;
const SECRET_BASENAMES = new Set(['.envrc', 'ssh_config', 'database.yml', '.pgpass', '.my.cnf', '.mylogin.cnf', 'pg_service.conf', '.pg_service.conf', '.npmrc', '.yarnrc.yml', '.pypirc', '.netrc']);

/** True for files that commonly hold secrets (.env, keys, certificates, DB and credential files). Templates and .pub are excluded. */
export function isSecretFile(p) {
  const n = String(p).replace(/\\/g, '/').replace(/\/+$/, '');
  const b = n.split('/').pop().toLowerCase();
  if (SECRET_DIRS.test(n) || SECRET_TOOL_FILES.test(n)) return true;
  if (/^\.env(\..+)?$/.test(b)) return !/\.(example|sample|template|dist|defaults?)$/.test(b);
  if (/^id_(rsa|dsa|ecdsa|ed25519)/.test(b)) return !b.endsWith('.pub');
  if (/\.(pem|key|crt|cer|der|p8|p12|pfx|pkcs12|ppk|jks|keystore|kdbx)$/.test(b)) return true;
  return SECRET_BASENAMES.has(b);
}

/** Check one normalized simple command. Returns [{ label, high }]. */
function checkCommand(argv, ctx) {
  const hits = [];
  const add = (label, high = false) => hits.push({ label, high });
  if (!argv.length) return hits;
  const name = cmdName(argv[0]);
  const args = argv.slice(1);
  const ps = ctx.mode === 'powershell';
  const dry = isDryRun(args);

  // --- nested interpreters: bash -c "...", pwsh -Command "...", cmd /c ..., eval
  if (['sh', 'bash', 'zsh', 'dash', 'ksh'].includes(name)) {
    const i = args.findIndex((t) => /^-[a-z]*c[a-z]*$/.test(t));
    if (i >= 0 && args[i + 1]) ctx.recurse(args[i + 1], 'bash');
  }
  if (['pwsh', 'powershell'].includes(name)) {
    const i = args.findIndex((t) => /^-(c|command)$/i.test(t));
    if (i >= 0) ctx.recurse(args.slice(i + 1).join(' '), 'powershell');
    if (has(args, /^-(e|enc|encodedcommand)$/i)) add('エンコードされた PowerShell コマンドの実行', true);
  }
  if (name === 'cmd') { const i = args.findIndex((t) => /^\/[ck]$/i.test(t)); if (i >= 0) ctx.recurse(args.slice(i + 1).join(' '), 'bash'); }
  if (name === 'eval') ctx.recurse(args.join(' '), 'bash');
  if (name === 'iex' || name === 'invoke-expression') { add('動的なコード実行（Invoke-Expression）'); ctx.recurse(args.join(' '), 'powershell'); }

  // --- deletion
  if ((ps && PS_DELETE.has(name)) || name === 'remove-item') {
    if (!dry && (has(args, /^-r(e(c(u(r(s(e)?)?)?)?)?)?$/i) || args.some(riskyPath) || ctx.piped)) add('再帰的・一括・絶対パスの削除', true);
  } else if (name === 'rm') {
    const recursive = has(args, /^--recursive$/) || shortHas(args, 'r') || shortHas(args, 'R');
    if (recursive || positionals(args).some(riskyPath)) add('再帰的・一括・絶対パスの削除', true);
  }
  if (['rd', 'rmdir', 'del', 'erase'].includes(name) && has(args, /^\/[sq]$/i)) add('再帰的な削除（cmd.exe）', true);
  if (name === 'find' && (args.includes('-delete') || (has(args, /^-(exec|execdir|ok)$/) && args.some((t) => ['rm', 'rmdir', 'shred'].includes(cmdName(t)))))) add('find による一括削除', true);
  if (['shred', 'wipefs', 'mkfs', 'format-volume', 'clear-disk', 'remove-partition', 'initialize-disk'].includes(name) || name.startsWith('mkfs.') || (name === 'dd' && has(args, /^of=/))) add('ディスク・ファイルの破壊的操作', true);

  // --- git (global options such as -C <path> are skipped)
  if (name === 'git') {
    let i = 0;
    const GARG = ['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env'];
    while (i < args.length && args[i].startsWith('-')) { const o = args[i]; i++; if (GARG.includes(o)) i++; }
    const sub = args[i];
    const rest = args.slice(i + 1);
    switch (sub) {
      case 'push':
        if (has(rest, /^--dry-run$/) || shortHas(rest, 'n')) break;
        if (has(rest, /^--(force|force-with-lease|force-if-includes|mirror|delete|prune)(=|$)/) || shortHas(rest, 'f') || shortHas(rest, 'd') || rest.some((t) => /^[+:]/.test(t))) add('強制 push またはリモートのブランチ削除', true);
        else add('リモートへの push');
        break;
      case 'reset': if (has(rest, /^--(hard|merge|keep)$/)) add('作業内容の破棄（git reset --hard）', true); break;
      case 'clean': if ((shortHas(rest, 'f') || has(rest, /^--force$/)) && !(shortHas(rest, 'n') || has(rest, /^--dry-run$/))) add('未追跡ファイルの削除（git clean）', true); break;
      case 'branch': if (shortHas(rest, 'D') || (has(rest, /^--delete$/) && has(rest, /^--force$/))) add('ブランチの強制削除'); break;
      case 'checkout': case 'restore':
        if (sub === 'restore' && rest.includes('--staged') && !rest.includes('--worktree')) break;
        if (rest.includes('.') || (sub === 'checkout' && rest.includes('--')) || has(rest, /^--force$/) || (sub === 'checkout' && shortHas(rest, 'f'))) add('作業ツリーの変更の破棄');
        break;
      case 'stash': if (['drop', 'clear'].includes(rest[0])) add('stash の破棄'); break;
      case 'rebase': if (!has(rest, /^--(abort|continue|quit|show-current-patch|edit-todo)$/)) add('履歴の書き換え（rebase）'); break;
      case 'filter-branch': case 'filter-repo': add('履歴の書き換え', true); break;
      case 'reflog': if (['expire', 'delete'].includes(rest[0])) add('reflog の削除', true); break;
      default: break;
    }
  }

  // --- package managers (npm --prefix app run deploy, pnpm -C app deploy, ...)
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(name)) {
    const pos = positionals(args, ['--prefix', '-C', '--dir', '--cwd', '--filter', '-F', '--workspace', '--registry', '--otp', '--tag', '--access', ...(name === 'npm' ? ['-w'] : [])]);
    const sub = pos[0];
    if (['publish', 'unpublish', 'deprecate'].includes(sub) && !dry) add('パッケージの公開', true);
    const BUILTIN = new Set(['install', 'i', 'ci', 'add', 'remove', 'rm', 'uninstall', 'update', 'up', 'upgrade', 'test', 't', 'start', 'run', 'run-script', 'exec', 'x', 'dlx', 'init', 'create', 'list', 'ls', 'outdated', 'audit', 'why', 'info', 'view', 'pack', 'link', 'config', 'cache', 'help', 'version', 'build', 'rebuild', 'prune', 'dedupe', 'login', 'logout', 'whoami', 'search', 'fund', 'doctor', 'workspaces', 'workspace', 'import', 'store', 'patch', 'env', 'licenses', 'root', 'bin', 'publish', 'unpublish', 'deprecate', 'set', 'get', 'node']);
    let script = null;
    if (sub === 'run' || sub === 'run-script') script = pos[1];
    else if (sub && !BUILTIN.has(sub) && name !== 'npm') script = sub;
    if (script && /(deploy|release|publish)/i.test(script)) add(`デプロイ・リリースの可能性があるスクリプト（${script.slice(0, 40)}）`);
    if (['exec', 'x', 'dlx'].includes(sub)) ctx.recurseArgv(pos.slice(1));
    if (name === 'yarn' && sub === 'workspace' && pos.length > 2) ctx.recurseArgv(['yarn', ...pos.slice(2)]);
  }
  if (['make', 'just', 'task', 'mage', 'rake', 'invoke'].includes(name)) {
    if (positionals(args, ['-C', '-f', '--file', '-j']).some((t) => /(deploy|release|publish)/i.test(t))) add('デプロイ・リリースの可能性があるターゲット');
  }

  // --- deploy / cloud / infrastructure CLIs
  const DEPLOY = { firebase: /^deploy$/, netlify: /^deploy$/, fly: /^(deploy|destroy)$/, flyctl: /^(deploy|destroy)$/, wrangler: /^(deploy|publish|delete)$/, serverless: /^(deploy|remove)$/, sls: /^(deploy|remove)$/, cdk: /^(deploy|destroy)$/, eb: /^(deploy|terminate)$/, heroku: /(deploy|destroy|rollback|scale)/ };
  if (DEPLOY[name] && positionals(args).some((t) => DEPLOY[name].test(t))) add(`デプロイ・外部環境の変更（${name}）`);
  if (name === 'vercel' && (args.includes('--prod') || positionals(args).some((t) => ['deploy', 'remove', 'rm'].includes(t)))) add('デプロイ・外部環境の変更（vercel）');

  if (name === 'aws') {
    const [svc, op] = positionals(args, ['--region', '--profile', '--output', '--endpoint-url', '--query', '--color', '--cli-read-timeout', '--cli-connect-timeout']);
    if (svc && op && svc !== 'sts') {
      const readOnly = /^(describe|list|get|head|wait|help|show|lookup|search|validate|estimate|test-|ls$)/.test(op);
      if (!readOnly) add(`AWS の変更操作（${svc} ${op}）`.slice(0, 80), /^(delete|terminate|remove|destroy|deregister|purge|rb$|rm$)/.test(op) || (op === 'sync' && args.includes('--delete')));
    }
  }
  if (['gcloud', 'az', 'doctl'].includes(name)) {
    const pos = positionals(args, ['--project', '--region', '--zone', '--subscription', '--resource-group', '-g', '--format', '--output', '-o', '--name', '-n', '--account', '--configuration']);
    const MUT = /^(delete|destroy|deploy|create|update|set|apply|remove|stop|start|restart|reset|resize|scale|import|rollback|purge|patch|enable|disable|upload|push|publish|swap|run|add-[\w-]+|remove-[\w-]+|set-[\w-]+)$/;
    if (pos[0] !== 'config' && pos.some((t) => MUT.test(t))) add(`クラウドの変更操作（${name}）`, pos.some((t) => /^(delete|destroy|purge)$/.test(t)));
  }
  if (['terraform', 'tofu', 'terragrunt'].includes(name)) {
    const pos = positionals(args);
    if (pos[0] === 'apply') add('インフラの変更（apply）', true);
    if (pos[0] === 'destroy') add('インフラの削除（destroy）', true);
    if (['import', 'taint', 'force-unlock'].includes(pos[0]) || (pos[0] === 'state' && ['rm', 'mv', 'push', 'replace-provider'].includes(pos[1])) || (pos[0] === 'workspace' && pos[1] === 'delete')) add('インフラ状態の変更');
  }
  if (name === 'pulumi') {
    const pos = positionals(args, ['-s', '--stack', '-C', '--cwd']);
    if (['up', 'update', 'destroy', 'refresh', 'import'].includes(pos[0]) || (pos[0] === 'stack' && pos[1] === 'rm')) add('インフラの変更（pulumi）', pos[0] === 'destroy');
  }
  if (name === 'kubectl' || name === 'oc') {
    const pos = positionals(args, ['-n', '--namespace', '--context', '--kubeconfig', '-l', '--selector', '-f', '--filename', '-o', '--output', '-c', '--container', '--cluster', '--user', '-k', '--image']);
    const v = pos[0];
    const MUT = ['apply', 'create', 'replace', 'patch', 'set', 'scale', 'autoscale', 'edit', 'delete', 'drain', 'cordon', 'uncordon', 'taint', 'label', 'annotate', 'expose', 'run', 'cp', 'exec'];
    const kDry = has(args, /^--dry-run(=(client|server))?$/);
    if (!kDry && (MUT.includes(v) || (v === 'rollout' && !['status', 'history'].includes(pos[1])))) add(`Kubernetes の変更（${v}）`, v === 'delete' || v === 'drain');
  }
  if (name === 'helm') {
    const v = positionals(args, ['-n', '--namespace', '--kube-context', '-f', '--values', '--set', '--version'])[0];
    if (['install', 'upgrade', 'uninstall', 'delete', 'rollback'].includes(v) && !dry) add(`Helm の変更（${v}）`, ['uninstall', 'delete'].includes(v));
  }
  if (['docker', 'podman', 'docker-compose'].includes(name)) {
    const a = name === 'docker-compose' ? ['compose', ...args] : args;
    const pos = positionals(a, ['-f', '--file', '-p', '--project-name', '--context', '-H', '--host', '--env-file', '--profile']);
    if (pos[0] === 'push' || (pos[0] === 'image' && pos[1] === 'push')) add('イメージの公開');
    if (pos[0] === 'compose' && pos[1] === 'down' && has(a, /^(-v|--volumes|--rmi)$/)) add('コンテナのボリューム（データ）削除', true);
    if ((pos[0] === 'system' && pos[1] === 'prune') || (pos[0] === 'volume' && ['rm', 'prune'].includes(pos[1]))) add('Docker のデータ削除', true);
  }
  if (name === 'gh') {
    const [a, b] = positionals(args, ['-R', '--repo', '-X', '--method', '-H', '--header', '-f', '-F', '--field', '--raw-field', '-t', '--title', '-b', '--body', '--body-file', '-B', '--base', '--head']);
    const GH = { release: ['create', 'delete', 'edit', 'upload'], repo: ['delete', 'create', 'edit', 'archive', 'rename'], pr: ['merge', 'close', 'create', 'comment'], issue: ['create', 'comment', 'close', 'delete', 'transfer'], secret: ['set', 'delete', 'remove'], variable: ['set', 'delete'], workflow: ['run'] };
    if (GH[a]?.includes(b)) add(`GitHub 上の変更（gh ${a} ${b}）`, b === 'delete');
    if (a === 'api') {
      const m = args.findIndex((t) => t === '-X' || t === '--method');
      const method = (m >= 0 ? args[m + 1] : has(args, /^(-f|-F|--field|--raw-field|--input)$/) ? 'POST' : 'GET') || 'GET';
      if (method.toUpperCase() !== 'GET') add(`GitHub API の変更（${method.toUpperCase().slice(0, 10)}）`, method.toUpperCase() === 'DELETE');
    }
  }

  // --- databases and migrations
  if (DB_CLIENTS.has(name) && /\b(drop\s+(table|database|schema)|truncate\s+(table\s+)?\w|delete\s+from\s+\w+\s*(;|$))/i.test(args.join(' '))) add('データベースのデータ削除', true);
  if (name === 'prisma' && ((args[0] === 'migrate' && ['deploy', 'reset'].includes(args[1])) || (args[0] === 'db' && args[1] === 'push' && args.includes('--force-reset')))) add('DB スキーマの適用・リセット', args[1] === 'reset' || args.includes('--force-reset'));
  if (['rails', 'rake'].includes(name) && has(args, /^db:(drop|reset|schema:load|purge)/)) add('DB の削除・リセット', true);
  if ((name === 'manage.py' && args[0] === 'flush') || (/^python[\d.]*$/.test(name) && cmdName(args[0] || '') === 'manage.py' && args[1] === 'flush')) add('DB の全データ削除（flush）', true);
  if (name === 'dotnet' && args[0] === 'ef' && args[1] === 'database' && args[2] === 'drop') add('DB の削除', true);

  // --- reading files that commonly hold secrets
  if (SECRET_READERS.has(name) && args.some(isSecretFile)) add('秘密情報を含む可能性のあるファイルの読み取り');

  return hits;
}

/** Download-then-execute within one tool call (piped, process substitution, or saved then run). */
function checkDownloadExec(cmds, raw) {
  const outputs = new Set();
  let downloaded = false;
  for (const { argv, piped } of cmds) {
    const name = cmdName(argv[0] || '');
    const args = argv.slice(1);
    if (DOWNLOADERS.has(name)) {
      downloaded = true;
      args.forEach((t, i) => {
        if (/^(-o|--output|-outfile|-destination)$/i.test(t) && args[i + 1]) outputs.add(cmdName(args[i + 1]));
        if (/^>/.test(t)) outputs.add(cmdName(t.replace(/^>+/, '') || args[i + 1] || ''));
        if (/^https?:\/\//i.test(t) && (shortHas(args, 'O') || name === 'wget')) outputs.add(cmdName(t.split(/[?#]/)[0]));
      });
      continue;
    }
    if (!downloaded) continue;
    if (piped && INTERPRETERS.has(name)) return true;
    const target = name === 'chmod' ? null : (INTERPRETERS.has(name) ? positionals(args)[0] : argv[0]);
    if (target && outputs.has(cmdName(target))) return true;
  }
  return /<\(\s*(curl|wget)\b/i.test(raw) && /\b(sh|bash|zsh|source)\b/.test(raw);
}

/** Analyze a shell command. Returns unique [{ label, high }]. */
export function analyzeShell(command, mode = 'bash') {
  const hits = [];
  const seen = new Set();
  const visit = (src, m, depth) => {
    if (depth > 4) return;
    const cmds = parseCommands(src, m).map((c) => ({ ...c, argv: normalize(c.argv) })).filter((c) => c.argv.length);
    for (const c of cmds) {
      const ctx = {
        mode: m,
        piped: c.piped,
        recurse: (s, mm) => visit(s, mm, depth + 1),
        recurseArgv: (argv) => { for (const h of checkCommand(normalize(argv), { ...ctx, piped: false })) hits.push(h); },
      };
      hits.push(...checkCommand(c.argv, ctx));
    }
    if (checkDownloadExec(cmds, src)) hits.push({ label: 'ダウンロードしたスクリプトの実行', high: true });
  };
  visit(String(command ?? ''), mode, 0);
  return hits.filter((h) => !seen.has(h.label) && seen.add(h.label));
}

/** Backward-compatible helper: list of labels. */
export const checkShell = (command, mode = 'bash') => analyzeShell(command, mode).map((h) => h.label);

// ------------------------------------------------------------------ secrets

const SECRET_RULES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, '秘密鍵'],
  [/\bsk-(ant-)?[A-Za-z0-9_-]{20,}/, 'APIキー'],
  [/\b[sr]k_live_[A-Za-z0-9]{16,}/, 'APIキー'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'APIキー'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS アクセスキー'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}/, 'GitHub トークン'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, 'Slack トークン'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'JWT'],
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]{3,}@/i, '認証情報を含む URL'],
];
const ASSIGNMENT = /(?<![A-Za-z0-9_])(password|passwd|pwd|secret|client[_-]?secret|api[_-]?key|access[_-]?key|auth[_-]?token|token|パスワード)\s*[:=：]\s*["'`]?([^\s"'`<>,]+)/gi;

/** Values that are clearly not secrets: placeholders, references, labels, names, prose. */
export function looksLikePlaceholder(v) {
  if (v.length < 6) return true;
  if (/^(\*+|x{3,}|\.{3}|<.*>|\[.*\]?|\$\{.*\}?|\$[A-Za-z_]\w*|%[A-Za-z_]\w*%?)$/i.test(v)) return true;
  if (/^(redacted|changeme|change-me|example|sample|dummy|placeholder|required|optional|unknown|undefined|none|null|true|false|your[-_].*|<.*)$/i.test(v)) return true;
  if (/^[A-Z][A-Z0-9_]{2,}$/.test(v)) return true;             // ENV_VAR_NAME
  if (/^[.~/]|[/\\]/.test(v)) return true;                    // path or file reference
  if (/[^\x00-\x7F]/.test(v)) return true;                    // prose (e.g. Japanese)
  return false;
}

/** Returns a label (never the value) if text looks like it contains a secret, else null. */
export function checkSecret(text) {
  const s = String(text ?? '');
  for (const [re, label] of SECRET_RULES) if (re.test(s)) return label;
  for (const m of s.matchAll(ASSIGNMENT)) if (!looksLikePlaceholder(m[2])) return `${m[1]} の値`;
  return null;
}

/** HAC-managed and shared AI-guidance files where secrets must never be written. */
export function isProtectedPath(p) {
  const n = String(p || '').replace(/\\/g, '/');
  return /(^|\/)\.hac\//.test(n)
    || /(^|\/)(CLAUDE|CLAUDE\.local|AGENTS)\.md$/i.test(n)
    || /(^|\/)\.claude\/settings\.json$/.test(n)
    || /(^|\/)\.claude\/rules\//.test(n);
}

function writtenText(input) {
  const parts = [input.content, input.new_string, input.new_source];
  if (Array.isArray(input.edits)) for (const e of input.edits) parts.push(e?.new_string);
  return parts.filter((x) => typeof x === 'string').join('\n');
}

// --------------------------------------------------------------------- main

/** Pure decision function: returns { decision: 'ask'|'deny', reason } or null. */
export function decide(data) {
  const tool = data?.tool_name;
  const input = data?.tool_input || {};
  if (tool === 'Bash' || tool === 'PowerShell') {
    const command = String(input.command ?? '');
    const mode = tool === 'PowerShell' ? 'powershell' : 'bash';
    if (/(\.hac[\\/]|CLAUDE(\.local)?\.md|AGENTS\.md|\.claude[\\/]settings\.json)/i.test(command)) {
      const found = checkSecret(command);
      if (found) return { decision: 'deny', reason: `${found}らしき文字列を HAC の管理ファイルに書き込もうとしています。秘密情報は保存せず、保管場所（例: .env の変数名）だけを記録してください。` };
    }
    const hits = analyzeShell(command, mode);
    if (!hits.length) return null;
    const high = hits.filter((h) => h.high).map((h) => h.label);
    const normal = hits.filter((h) => !h.high).map((h) => h.label);
    const parts = [];
    if (high.length) parts.push(`特に危険: ${high.join('、')}`);
    if (normal.length) parts.push(normal.join('、'));
    return { decision: 'ask', reason: `高リスク操作の可能性（${parts.join(' / ')}）。実行前に人間の承認が必要です。` };
  }
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
    const path = input.file_path ?? input.notebook_path;
    if (!isProtectedPath(path)) return null;
    const found = checkSecret(writtenText(input));
    if (found) return { decision: 'deny', reason: `${found}らしき文字列を HAC の管理ファイルに書き込もうとしています。秘密情報は保存せず、保管場所（例: .env の変数名）だけを記録してください。` };
  }
  return null;
}

function main() {
  let result;
  try {
    const data = JSON.parse(readFileSync(0, 'utf8'));
    if (!data || typeof data !== 'object') throw new Error('bad input');
    result = decide(data);
  } catch {
    // Fail closed without echoing input (it may contain secrets).
    process.stderr.write('[HAC guard] 入力を検査できなかったため、安全のため操作を止めました（詳細は出力しません）。');
    process.exit(2);
  }
  if (result) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: result.decision, permissionDecisionReason: `[HAC guard] ${result.reason}` },
    }));
  }
  process.exit(0);
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/guard.mjs')) main();
