import { simpleGit } from 'simple-git';
import path from 'path';
import fs from 'fs';

/**
 * Find the git repository root starting from a given directory.
 */
export async function findRepoRoot(startDir: string): Promise<string> {
  const git = simpleGit(startDir);
  try {
    const root = await git.revparse(['--show-toplevel']);
    return root.trim();
  } catch {
    throw new Error(`Not a git repository: ${startDir}`);
  }
}

/**
 * Check if the current directory has a git repository.
 */
export async function isGitRepo(dir: string): Promise<boolean> {
  try {
    await findRepoRoot(dir);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get all files tracked by git in the repo.
 */
export async function getTrackedFiles(repoRoot: string): Promise<string[]> {
  const git = simpleGit(repoRoot);
  try {
    const output = await git.raw(['ls-files']);
    return output
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((f: string) => f.trim());
  } catch {
    return [];
  }
}

/**
 * Check if a file exists in the working tree.
 */
export function fileExists(filePath: string): boolean {
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
}

/**
 * Normalize a relative file path to use forward slashes.
 */
export function normalizePath(filePath: string): string {
  return filePath.replace(/\\/g, '/');
}

/**
 * Get the base name without extension.
 */
export function getBaseName(filePath: string): string {
  return path.basename(filePath, path.extname(filePath));
}

/**
 * Get the directory of a file relative to the repo root.
 */
export function getRelativeDir(filePath: string, repoRoot: string): string {
  const rel = path.relative(repoRoot, filePath);
  return normalizePath(path.dirname(rel));
}
