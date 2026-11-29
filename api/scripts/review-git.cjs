// Read-only review. Does not stage, change Git configuration or print secret values.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parse } = require('dotenv');
const root = path.resolve(__dirname, '../..');
const git = (...args) =>
  execFileSync('git', ['-c', `safe.directory=${root.replaceAll('\\', '/')}`, ...args], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const candidates = [
  ...new Set(
    git('ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean),
  ),
];
const changed = [
  ...git('diff', '--name-only', 'HEAD', '-z').split('\0'),
  ...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
].filter(Boolean);
const local = parse(fs.readFileSync(path.join(root, 'api/.env')));
const secrets = Object.entries(local)
  .filter(([key, value]) => /PASSWORD|SECRET|TOKEN|PRIVATE_KEY/.test(key) && value.length > 0)
  .map(([, value]) => value);
const findings = [];
for (const file of candidates) {
  if (/(^|\/)\.env($|\.)/.test(file) && !file.endsWith('.env.example'))
    findings.push({ file, reason: 'private environment candidate' });
  if (
    /(^|\/)(node_modules|dist|Build|coverage|test-results|\.npm-cache)\/|\.(log|pem|key|p12|pfx|sqlite|db|dump|bak)$/.test(
      file,
    )
  )
    findings.push({ file, reason: 'local output or credential candidate' });
  const absolute = path.join(root, file);
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) continue;
  const buffer = fs.readFileSync(absolute);
  if (buffer.includes(0)) continue;
  const content = buffer.toString('utf8');
  // Short dictionary passwords can also be legitimate provider/user names.
  // Match those only in credential assignments; long secrets match anywhere.
  if (
    secrets.some((secret) => {
      if (secret.length >= 16) return content.includes(secret);
      const escaped = secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(
        '(?:DB_(?:ADMIN_)?PASSWORD|password|senha)["\']?\\s*[:=]\\s*["\']?' +
          escaped +
          '(?:["\'\\s,;]|$)',
        'i',
      ).test(content);
    })
  )
    findings.push({ file, reason: 'matches private environment secret' });
  if (
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:ghp_|github_pat_|AKIA)[a-zA-Z0-9_]{16,}|(?:postgres(?:ql)?|mysql):\/\/[^\s:/]+:[^\s@]+@/.test(
      content,
    )
  )
    findings.push({ file, reason: 'credential pattern' });
}
const transient = changed.filter((file) => /^\.craft-anything\.tmp-\d+-\d+$/.test(file));
const outside = changed.filter(
  (file) =>
    !/^(api\/|cliente\/|documentacao\/|README\.md$)/.test(file) && !transient.includes(file),
);
git('diff', '--check');
const trackedEnv = git('ls-files', 'api/.env').trim();
const result = {
  branch: git('branch', '--show-current').trim(),
  commit: git('log', '-1', '--format=%H %s').trim(),
  candidateCount: candidates.length,
  changed,
  outside,
  transient,
  findings,
  trackedEnv: !!trackedEnv,
  staged: git('diff', '--cached', '--name-only').trim(),
  ignored: git('status', '--short', '--ignored')
    .split(/\r?\n/)
    .filter((line) => line.startsWith('!!')),
  status: git('status', '--short', '--branch').trim(),
  stat: git('diff', '--stat').trim(),
  nameStatus: git('diff', '--name-status').trim(),
};
fs.mkdirSync(path.join(root, 'api/.cache'), { recursive: true });
fs.writeFileSync(path.join(root, 'api/.cache/git-review.json'), JSON.stringify(result, null, 2));
process.stdout.write(
  JSON.stringify({
    ...result,
    changed: changed.length,
    ignored: result.ignored.length,
    status: undefined,
    stat: undefined,
    nameStatus: undefined,
  }) + '\n',
);
if (outside.length || findings.length || trackedEnv || result.staged) process.exitCode = 1;
