import fg from 'fast-glob';
import path from 'path';
import fs from 'fs';
import { normalizePath } from '../git/files.js';

export interface TestFile {
  path: string;
  relativePath: string;
  imports: string[];  // resolved absolute paths of files this test imports
  framework: 'vitest' | 'playwright' | 'unknown';
}

/**
 * Detect whether a test file is Playwright or Vitest based on content.
 */
function detectFramework(filePath: string): 'vitest' | 'playwright' | 'unknown' {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    if (content.includes('@playwright/test') || content.includes('playwright/test')) {
      return 'playwright';
    }
    if (content.includes('vitest') || content.includes('from \'vi\'') || content.includes('describe(') || content.includes('it(')) {
      return 'vitest';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Discover all test files in the repository matching the given patterns.
 */
export async function discoverTests(
  repoRoot: string,
  testPatterns: string[],
  ignorePatterns: string[]
): Promise<TestFile[]> {
  const absolutePatterns = testPatterns.map(p => normalizePath(path.join(repoRoot, p)));
  const absoluteIgnores = ignorePatterns.map(p => normalizePath(path.join(repoRoot, p)));

  const files = await fg(absolutePatterns, {
    ignore: absoluteIgnores,
    absolute: true,
    onlyFiles: true,
    followSymbolicLinks: false,
  });

  return files.map(filePath => {
    const relativePath = normalizePath(path.relative(repoRoot, filePath));
    return {
      path: filePath,
      relativePath,
      imports: [],  // populated by dependency graph
      framework: detectFramework(filePath),
    };
  });
}

/**
 * Build a lookup map from relative path → TestFile for fast access.
 */
export function buildTestRegistry(tests: TestFile[]): Map<string, TestFile> {
  const registry = new Map<string, TestFile>();
  for (const test of tests) {
    registry.set(test.relativePath, test);
    registry.set(test.path, test);
  }
  return registry;
}
