import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const types =
  '(?:feat|fix|chore|docs|refactor|test|ci|style|perf|build|revert)';
const subjectPattern = new RegExp(`^${types}\\([a-z][a-z0-9-]*\\): [a-z].+$`);
const branchPattern = new RegExp(`^${types}/[a-z0-9]+(?:-[a-z0-9]+)*$`);
// Paths that no part of `task check` reads. A commit that touches only these
// cannot change its result, so it is not checked on its own.
const checkInertPattern =
  /^(?:\.github\/|\.agents\/|\.claude\/|[^/]+\.md$|LICENSE$|THIRD_PARTY_LICENSES$)/;
function git(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (result.status !== 0)
    throw new Error(result.stderr || 'git command failed');
  return result.stdout.trim();
}
function validateSubject(subject) {
  if (
    subject.length > 72 ||
    !subjectPattern.test(subject) ||
    /\b(?:wip|fixup|squash|step|phase)\b|fix lint|address review/i.test(subject)
  )
    throw new Error(`Invalid Conventional Commit subject: ${subject}`);
}
const [mode, base, head = 'HEAD'] = process.argv.slice(2);
if (mode === 'pr') {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (!event.pull_request) throw new Error('PR event required');
  validateSubject(event.pull_request.title);
  if (!branchPattern.test(event.pull_request.head.ref))
    throw new Error(`Invalid branch name: ${event.pull_request.head.ref}`);
  console.log('PR title and branch name passed.');
} else if (mode === 'plan') {
  // Validates the metadata of every commit, then names the ones that need a
  // `task check` run of their own. CI gives each of those its own runner.
  if (!base) throw new Error('Base revision required');
  const commits = git(['rev-list', '--reverse', `${base}..${head}`])
    .split('\n')
    .filter(Boolean);
  if (!commits.length) throw new Error('No commits to validate');
  const toCheck = [];
  for (const sha of commits) {
    validateSubject(git(['show', '-s', '--format=%s', sha]));
    const parents = git(['show', '-s', '--format=%P', sha])
      .split(' ')
      .filter(Boolean);
    if (parents.length > 1)
      throw new Error(`${sha}: merge commits are forbidden`);
    const message = git([
      'show',
      '-s',
      '--format=%(trailers:key=Co-Authored-By,valueonly)',
      sha,
    ]);
    if (
      !/^(?:(?:Codex|Claude|Gemini) .+ <noreply@(?:openai\.com|anthropic\.com|google\.com)>|.+ \(OpenCode\) <noreply@opencode\.ai>)$/m.test(
        message,
      )
    )
      throw new Error(`${sha}: missing agent Co-Authored-By trailer`);
    const changed = git([
      'diff-tree',
      '--no-commit-id',
      '--name-only',
      '-r',
      sha,
    ])
      .split('\n')
      .filter(Boolean);
    let verdict = 'needs its own task check';
    if (sha === commits.at(-1)) {
      verdict = 'head commit, task check runs in the checks job';
    } else if (
      changed.length &&
      changed.every((path) => checkInertPattern.test(path))
    ) {
      verdict = 'touches only files task check does not read';
    } else {
      toCheck.push(sha);
    }
    console.log(`${sha}: commit metadata passed; ${verdict}`);
  }
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `commits=${JSON.stringify(toCheck)}\n`,
    );
} else throw new Error('Expected pr or plan mode');
