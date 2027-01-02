import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { app } from '../src/server/index.js';
import { closeDb, getDb } from '../src/db/index.js';
import { addDirAuthorization } from '../src/db/dir-authorizations.js';
import { addGitAuthorization } from '../src/db/git-authorizations.js';

let root = '';
let repo = '';

function git(args: string[], cwd = repo): string {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !key.startsWith('GIT_')) env[key] = value;
  }
  const result = Bun.spawnSync(['git', ...args], { cwd, env, stdout: 'pipe', stderr: 'pipe' });
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  return result.stdout.toString().trim();
}

function commit(files: Record<string, string>, message: string): string {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), content);
  }
  git(['add', '-A']);
  git(['commit', '-m', message]);
  return git(['rev-parse', 'HEAD']);
}

function storedRef(token: string): string {
  return (getDb().query('SELECT commit_hash FROM git_authorizations WHERE token = ?')
    .get(token) as { commit_hash: string }).commit_hash;
}

beforeEach(() => {
  closeDb();
  root = mkdtempSync(join(tmpdir(), 'drop-git-scope-'));
  process.env.DROP_DB = join(root, 'drop.db');
  process.env.DROP_CONFIG = join(root, 'config.json');
  repo = join(root, 'repo');
  mkdirSync(repo);
  git(['init', '-b', 'main']);
  git(['config', 'core.hooksPath', '/dev/null']);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'Test User']);
});

afterEach(() => {
  closeDb();
  delete process.env.DROP_DB;
  delete process.env.DROP_CONFIG;
  rmSync(root, { recursive: true, force: true });
});

describe('allow-git pins the commit at share time', () => {
  test('a commit made after sharing HEAD is not served', async () => {
    commit({ 'a.txt': 'base\n' }, 'base');
    const shared = commit({ 'a.txt': 'one\n' }, 'shared commit');
    const { token } = addGitAuthorization(repo, 'HEAD', 60);
    commit({ 'plan.txt': 'later body\n' }, 'later subject');

    const res = await app.request(`/git/${token}`);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain(shared.slice(0, 12));
    expect(html).toContain('a.txt');
    expect(html).not.toContain('later subject');
    expect(html).not.toContain('later body');
  });

  test('branches, tags, relative refs and short hashes are stored as full hashes', () => {
    const first = commit({ 'a.txt': 'one\n' }, 'first');
    const second = commit({ 'a.txt': 'two\n' }, 'second');
    git(['tag', '-a', 'v1', '-m', 'annotated']);

    expect(storedRef(addGitAuthorization(repo, 'HEAD~1', 60).token)).toBe(first);
    for (const ref of ['main', 'v1', second.slice(0, 8), second]) {
      expect(storedRef(addGitAuthorization(repo, ref, 60).token)).toBe(second);
    }
  });

  test('ranges, options and unknown refs are rejected without creating a share', () => {
    commit({ 'a.txt': 'one\n' }, 'first');
    commit({ 'a.txt': 'two\n' }, 'second');
    for (const ref of ['HEAD~1..HEAD', '^HEAD', '--all', '-n5', 'missing', '']) {
      expect(() => addGitAuthorization(repo, ref, 60)).toThrow('Not a single commit');
    }
    expect(getDb().query('SELECT COUNT(*) AS cnt FROM git_authorizations').get()).toEqual({ cnt: 0 });
  });

  test('older rows that stored a moving ref are refused', async () => {
    commit({ 'a.txt': 'one\n' }, 'old subject');
    const now = Date.now() / 1000;
    getDb().query('INSERT INTO git_authorizations (token, repo_path, commit_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
      .run('legacy-token', repo, 'HEAD', now, now + 60);

    const res = await app.request('/git/legacy-token');
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('old subject');
  });
});

describe('directory shares below the repository root', () => {
  test('list only commits that touch the shared directory', async () => {
    const inside = commit({ 'pub/a.txt': 'one\n' }, 'inside subject');
    const outside = commit({ 'private/plan.txt': 'x\n' }, 'outside subject');
    const { token } = addDirAuthorization(join(repo, 'pub'), 60, []);

    const list = await (await app.request(`/d/${token}/api/git/commits`)).json() as any;
    expect(list.commits.map((c: any) => c.sha)).toEqual([inside]);
    expect((await app.request(`/d/${token}/api/git/commit/${outside}`)).status).toBe(403);
  });

  test('a mixed commit shows only files and diffs inside the shared directory', async () => {
    commit({ 'pub/a.txt': 'one\n' }, 'base');
    const sha = commit({ 'pub/a.txt': 'inside change\n', 'private/plan.txt': 'outside change\n' }, 'mixed');
    const { token } = addDirAuthorization(join(repo, 'pub'), 60, []);

    const body = await (await app.request(`/d/${token}/api/git/commit/${sha}`)).json() as any;
    expect(body.file_count).toBe(1);
    expect(body.diff_html).toContain('inside change');
    expect(body.diff_html).not.toContain('plan.txt');
    expect(body.diff_html).not.toContain('private');
    expect(body.diff_html).not.toContain('excluded');
  });

  test('exclude rules apply relative to the shared directory, including non-ASCII names', async () => {
    commit({ 'pub/a.txt': 'base\n' }, 'base');
    const sha = commit({ 'pub/a.txt': 'ok\n', 'pub/内部/计划.txt': 'hidden body\n', 'pub/说明.txt': 'visible body\n' }, 'names');
    const { token } = addDirAuthorization(join(repo, 'pub'), 60, ['内部']);

    const body = await (await app.request(`/d/${token}/api/git/commit/${sha}`)).json() as any;
    expect(body.diff_html).toContain('说明.txt');
    expect(body.diff_html).toContain('visible body');
    expect(body.diff_html).not.toContain('计划');
    expect(body.diff_html).not.toContain('hidden body');
  });
});

describe('--head / --tail', () => {
  test('the CLI warns that the link still exposes the whole file', async () => {
    const { resolveDisplayLimitWarning } = await import('../src/shared/display-limit.js');
    expect(resolveDisplayLimitWarning({ head: '5' })).toContain('full file');
    expect(resolveDisplayLimitWarning({ tail: '5' })).toContain('full file');
    expect(resolveDisplayLimitWarning({})).toBeNull();
  });
});
