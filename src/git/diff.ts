import { simpleGit } from 'simple-git';
import path from 'path';

export interface ChangedFile {
  path: string;
  relativePath: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  changedLines: number[];
  additions: number;
  deletions: number;
}

export interface ChangeSet {
  files: ChangedFile[];
  commit: string;
  branch: string;
  baseBranch: string;
}

/**
 * Parse a unified diff line range like @@ -10,7 +12,5 @@
 * Returns an array of changed line numbers in the new file.
 */
function parseHunkHeader(hunk: string): number[] {
  const match = hunk.match(/@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
  if (!match) return [];

  const start = parseInt(match[1], 10);
  const count = match[2] !== undefined ? parseInt(match[2], 10) : 1;
  const lines: number[] = [];
  for (let i = start; i < start + count; i++) {
    lines.push(i);
  }
  return lines;
}

/**
 * Get the set of changed files between baseBranch and HEAD (or staged/unstaged changes).
 */
export async function getChangeSet(
  repoRoot: string,
  baseBranch: string = 'main'
): Promise<ChangeSet> {
  const git = simpleGit(repoRoot);

  // Get current branch
  let branch = 'HEAD';
  try {
    const status = await git.status();
    branch = status.current ?? 'HEAD';
  } catch {
    // detached HEAD or other edge cases
  }

  // Get current commit
  let commit = '';
  try {
    const log = await git.log(['--oneline', '-1']);
    commit = log.latest?.hash ?? '';
  } catch {
    // no commits yet
  }

  // Try to get diff against base branch first, fall back to HEAD~1
  let diffOutput = '';
  let diffSummary: Array<{ file: string; changes: number; insertions: number; deletions: number; binary: boolean }> = [];

  try {
    // Try merge-base diff (correct way to get PR-like diff)
    const mergeBase = await git.raw(['merge-base', baseBranch, 'HEAD']);
    const base = mergeBase.trim();
    diffOutput = await git.raw(['diff', `${base}...HEAD`, '--unified=0', '-w', '-b', '--ignore-blank-lines']);
    const summary = await git.diffSummary([`${base}...HEAD`, '-w', '-b', '--ignore-blank-lines']);
    diffSummary = summary.files as typeof diffSummary;
  } catch {
    try {
      // Fall back to HEAD~1
      diffOutput = await git.raw(['diff', 'HEAD~1', '--unified=0', '-w', '-b', '--ignore-blank-lines']);
      const summary = await git.diffSummary(['HEAD~1', '-w', '-b', '--ignore-blank-lines']);
      diffSummary = summary.files as typeof diffSummary;
    } catch {
      // Fall back to staged + unstaged changes
      diffOutput = await git.raw(['diff', 'HEAD', '--unified=0', '-w', '-b', '--ignore-blank-lines']);
      const summary = await git.diffSummary(['HEAD', '-w', '-b', '--ignore-blank-lines']);
      diffSummary = summary.files as typeof diffSummary;
    }
  }

  // Also pick up untracked/staged changes not yet committed
  let stagedDiff = '';
  let stagedSummary: typeof diffSummary = [];
  try {
    stagedDiff = await git.raw(['diff', '--cached', '--unified=0', '-w', '-b', '--ignore-blank-lines']);
    const staged = await git.diffSummary(['--cached', '-w', '-b', '--ignore-blank-lines']);
    stagedSummary = staged.files as typeof diffSummary;
  } catch {
    // no staged changes
  }

  const allSummaries = [...diffSummary, ...stagedSummary];
  const allDiff = diffOutput + '\n' + stagedDiff;

  const files: ChangedFile[] = [];
  const seen = new Set<string>();

  for (const fileSummary of allSummaries) {
    const filePath = fileSummary.file;
    if (seen.has(filePath)) continue;
    seen.add(filePath);

    // Determine status
    let status: ChangedFile['status'] = 'modified';
    if (filePath.includes('=>')) {
      status = 'renamed';
    }

    // Parse changed lines from full diff
    const changedLines = parseChangedLines(allDiff, filePath);

    files.push({
      path: path.join(repoRoot, filePath),
      relativePath: filePath,
      status,
      changedLines,
      additions: fileSummary.insertions,
      deletions: fileSummary.deletions,
    });
  }

  // Also capture added/deleted files from git status
  try {
    const status = await git.status();
    for (const f of [...status.created, ...status.not_added]) {
      if (!seen.has(f)) {
        seen.add(f);
        files.push({
          path: path.join(repoRoot, f),
          relativePath: f,
          status: 'added',
          changedLines: [],
          additions: 0,
          deletions: 0,
        });
      }
    }
    for (const f of status.deleted) {
      if (!seen.has(f)) {
        seen.add(f);
        files.push({
          path: path.join(repoRoot, f),
          relativePath: f,
          status: 'deleted',
          changedLines: [],
          additions: 0,
          deletions: 0,
        });
      }
    }
  } catch {
    // ignore
  }

  return { files, commit, branch, baseBranch };
}

/**
 * Parse changed line numbers for a specific file from unified diff output.
 */
function parseChangedLines(diffOutput: string, filePath: string): number[] {
  const lines = diffOutput.split('\n');
  const changedLines: number[] = [];
  let inFile = false;

  for (const line of lines) {
    if (line.startsWith('--- ') || line.startsWith('+++ ')) {
      if (line.includes(filePath)) {
        inFile = true;
      } else if (line.startsWith('--- ')) {
        inFile = false;
      }
    }
    if (inFile && line.startsWith('@@')) {
      changedLines.push(...parseHunkHeader(line));
    }
  }

  return changedLines;
}
