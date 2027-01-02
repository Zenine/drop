import { randomBytes } from 'crypto';
import { resolve, join } from 'path';
import { existsSync } from 'fs';
import { getDb } from './index.js';
import {
  TOKEN_LENGTH,
  STATUS_VALID, STATUS_EXPIRED, STATUS_NOT_FOUND,
} from '../shared/constants.js';
import type { GitAuthorization, GitCommitInfo, GitFileInfo, AuthorizationStatus } from '../shared/types.js';

const FULL_COMMIT_HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export function isFullCommitHash(ref: string): boolean {
  return FULL_COMMIT_HASH.test(ref);
}

/**
 * Resolve a ref (HEAD, branch, tag, short hash, HEAD~1...) to the commit it
 * names right now. Ranges, exclusions and option-like input are rejected.
 */
export function resolveGitCommit(repoPath: string, ref: string): string {
  const message = `Not a single commit: ${ref || '(empty)'}`;
  if (!ref || ref.startsWith('-')) throw new Error(message);
  let hash: string;
  try {
    hash = runGit(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], resolve(repoPath)).trim();
  } catch {
    throw new Error(message);
  }
  if (!isFullCommitHash(hash)) throw new Error(message);
  return hash;
}

export function addGitAuthorization(
  repoPath: string,
  ref: string,
  ttl: number,
): { token: string; isNew: boolean } {
  const absRepo = resolve(repoPath);
  if (!existsSync(join(absRepo, '.git'))) {
    throw new Error(`Not a git repository: ${absRepo}`);
  }
  // Store the commit itself, never the ref: a stored HEAD or branch name would
  // keep following new commits that the owner never chose to share.
  const commitHash = resolveGitCommit(absRepo, ref);

  const now = Date.now() / 1000;
  const db = getDb();

  const existing = db.query(
    'SELECT token FROM git_authorizations WHERE repo_path = ? AND commit_hash = ? AND expires_at > ?',
  ).get(absRepo, commitHash, now) as { token: string } | null;

  if (existing) {
    db.query(
      'UPDATE git_authorizations SET expires_at = ? WHERE token = ?',
    ).run(now + ttl, existing.token);
    return { token: existing.token, isNew: false };
  }

  const token = randomBytes(TOKEN_LENGTH).toString('hex');
  db.query(
    'INSERT INTO git_authorizations (token, repo_path, commit_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
  ).run(token, absRepo, commitHash, now, now + ttl);
  return { token, isNew: true };
}

export function lookupGitAuthorization(token: string): { row: GitAuthorization | null; status: AuthorizationStatus } {
  const db = getDb();
  const row = db.query(
    'SELECT token, repo_path, commit_hash, created_at, expires_at FROM git_authorizations WHERE token = ?',
  ).get(token) as GitAuthorization | null;

  if (!row) return { row: null, status: STATUS_NOT_FOUND };
  if (Date.now() / 1000 > row.expires_at) return { row, status: STATUS_EXPIRED };
  return { row, status: STATUS_VALID };
}

function cleanGitEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('GIT_') && value !== undefined) env[key] = value;
  }
  return env;
}

function runGit(args: string[], cwd: string): string {
  const result = Bun.spawnSync(['git', ...args], { cwd, env: cleanGitEnv() });
  if (result.exitCode !== 0) {
    throw new Error(`git ${args[0]} failed: ${result.stderr.toString()}`);
  }
  return result.stdout.toString();
}

export function getGitCommitInfo(repoPath: string, commitHash: string): GitCommitInfo {
  const logOutput = runGit(
    ['log', '-1', '--format=%H%n%an%n%ae%n%aI%n%s%n%b', commitHash],
    repoPath,
  );
  const lines = logOutput.trim().split('\n', 6);

  const info: GitCommitInfo = {
    hash: lines[0] || commitHash,
    author_name: lines[1] || '',
    author_email: lines[2] || '',
    date: lines[3] || '',
    subject: lines[4] || '',
    body: (lines[5] || '').trim(),
    files: [],
  };

  // `--relative` limits output to repoPath and prints paths relative to it, so a
  // share of a subdirectory never names files outside it (no-op at the root).
  // `-z` keeps non-ASCII names unquoted so they can be matched and diffed.
  const numstatOutput = runGit(
    ['diff-tree', '--no-commit-id', '-r', '-m', '--first-parent', '--relative', '--numstat', '-z', commitHash],
    repoPath,
  );

  // `-m` makes diff-tree emit one numstat row per parent; `--first-parent`
  // limits which parent's diff that is, but for a single commit it does not
  // collapse the per-parent rows into one. For a merge that resolves a real
  // conflict (the same path touched relative to more than one parent) the
  // path can still appear more than once with different added/deleted
  // counts. Dedupe by path, keeping the first occurrence, so callers never
  // render or count the same file twice.
  const files: GitFileInfo[] = [];
  const seenPaths = new Set<string>();
  for (const line of numstatOutput.split('\0')) {
    if (!line) continue;
    const [added, deleted, ...rest] = line.split('\t');
    if (rest.length > 0) {
      const path = rest.join('\t');
      if (seenPaths.has(path)) continue;
      seenPaths.add(path);
      files.push({ path, added, deleted, diff: '' });
    }
  }

  for (const f of files) {
    const pathspec = `:(literal)${f.path}`;
    try {
      f.diff = runGit(
        ['diff', '--relative', `${commitHash}~1`, commitHash, '--', pathspec],
        repoPath,
      );
    } catch {
      try {
        f.diff = runGit(
          ['show', '--relative', commitHash, '--', pathspec],
          repoPath,
        );
      } catch {
        f.diff = '';
      }
    }
  }

  info.files = files;
  return info;
}
