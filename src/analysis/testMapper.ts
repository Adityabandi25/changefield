import path from 'path';
import type { ChangedFile } from '../git/diff.js';
import type { TestFile } from './testDiscovery.js';
import type { DependencyGraph } from './dependencyGraph.js';
import { findDependents } from './dependencyGraph.js';
import { normalizePath, getBaseName } from '../git/files.js';
import type { ModeConfig } from '../config/config.js';

export interface TestMappingResult {
  test: TestFile;
  reason: string;
  confidence: 'high' | 'medium' | 'low';
}

/**
 * Rule 1: Direct name match.
 * paymentService.ts → paymentService.test.ts, paymentService.spec.ts
 */
function applyNameMatchRule(
  changedFile: ChangedFile,
  tests: TestFile[]
): TestMappingResult[] {
  const baseName = getBaseName(changedFile.relativePath).toLowerCase();
  const results: TestMappingResult[] = [];

  for (const test of tests) {
    const testBase = getBaseName(test.relativePath).toLowerCase();
    // Remove .test or .spec suffix for comparison
    const testBaseCleaned = testBase
      .replace(/\.test$/, '')
      .replace(/\.spec$/, '');

    if (testBaseCleaned === baseName || testBase === baseName) {
      results.push({
        test,
        reason: `Name match: ${path.basename(changedFile.relativePath)} ↔ ${path.basename(test.relativePath)}`,
        confidence: 'high',
      });
    }
  }

  return results;
}

/**
 * Rule 2: Same directory match.
 * src/payment/* → tests/payment/*
 */
function applyDirectoryMatchRule(
  changedFile: ChangedFile,
  tests: TestFile[],
  sourceRoot: string,
  testRoot: string
): TestMappingResult[] {
  const changedDir = normalizePath(path.dirname(changedFile.relativePath));
  const results: TestMappingResult[] = [];

  // Get the sub-directory relative to sourceRoot
  const sourceRootNorm = normalizePath(sourceRoot);
  let subDir = changedDir;
  if (subDir.startsWith(sourceRootNorm)) {
    subDir = subDir.slice(sourceRootNorm.length).replace(/^\//, '');
  }

  const expectedTestDir = normalizePath(path.join(testRoot, subDir));

  for (const test of tests) {
    const testDir = normalizePath(path.dirname(test.relativePath));
    if (testDir === expectedTestDir || testDir.startsWith(expectedTestDir + '/')) {
      results.push({
        test,
        reason: `Directory match: ${changedDir} → ${testDir}`,
        confidence: 'medium',
      });
    }
  }

  return results;
}

/**
 * Rule 3 & 4: Import chain (transitive) — walk reverse dependency graph.
 * If test imports (directly or transitively) the changed file, it's affected.
 */
function applyImportChainRule(
  changedFiles: ChangedFile[],
  tests: TestFile[],
  reverseGraph: DependencyGraph,
  maxDepth: number
): TestMappingResult[] {
  const changedPaths = changedFiles.map(f => normalizePath(f.path));
  const affected = findDependents(changedPaths, reverseGraph, maxDepth);

  const results: TestMappingResult[] = [];
  for (const test of tests) {
    const testPath = normalizePath(test.path);
    if (affected.has(testPath)) {
      const depth = affected.get(testPath)!;
      let reason = '';
      
      if (depth === 1) {
        reason = 'Direct dependency';
      } else {
        reason = `Transitive dependency → ${depth} levels`;
      }
      
      results.push({
        test,
        reason,
        confidence: 'high',
      });
    }
  }

  return results;
}

/**
 * Master test mapper. Applies all rules and deduplicates results.
 */
export function mapChangesToTests(
  changedFiles: ChangedFile[],
  tests: TestFile[],
  reverseGraph: DependencyGraph,
  mode: ModeConfig,
  sourceRoot: string,
  testRoot: string
): Map<string, TestMappingResult> {
  const results = new Map<string, TestMappingResult>();

  function addResult(r: TestMappingResult) {
    const key = r.test.relativePath;
    // Keep highest confidence result if duplicate
    if (!results.has(key) || r.confidence === 'high') {
      results.set(key, r);
    }
  }

  for (const changedFile of changedFiles) {
    // Rule 1: Name match
    if (mode.includeNameMatch) {
      for (const r of applyNameMatchRule(changedFile, tests)) {
        addResult(r);
      }
    }

    // Rule 2: Directory match
    if (mode.includeDirectoryMatch) {
      for (const r of applyDirectoryMatchRule(changedFile, tests, sourceRoot, testRoot)) {
        addResult(r);
      }
    }
  }

  // Rule 3 & 4: Import chain (applied across all changed files at once)
  if (mode.includeImportChain) {
    for (const r of applyImportChainRule(changedFiles, tests, reverseGraph, mode.transitiveDepth)) {
      addResult(r);
    }
  }

  return results;
}
