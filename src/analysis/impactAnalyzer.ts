import fs from 'fs';
import path from 'path';
import fg from 'fast-glob';
import { getChangeSet, type ChangeSet } from '../git/diff.js';
import { findRepoRoot, normalizePath } from '../git/files.js';
import { discoverTests, type TestFile } from './testDiscovery.js';
import { buildDependencyGraph } from './dependencyGraph.js';
import { mapChangesToTests, type TestMappingResult } from './testMapper.js';
import { loadConfig, type ChangeShieldConfig } from '../config/config.js';
import { loadHistory, isTestFlaky, type TestHistoryDatabase } from './history.js';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ImpactResult {
  changeSet: ChangeSet;
  config: ChangeShieldConfig;
  allTests: TestFile[];
  affectedTests: Array<TestFile & { reason: string; confidence: 'high' | 'medium' | 'low' }>;
  skippedTests: TestFile[];
  impactPercentage: number;
  risk: RiskLevel;
  riskScore: number;
  breakdown: any;
  mode: 'safe' | 'balanced' | 'aggressive';
  repoRoot: string;
}

export interface AnalyzeOptions {
  cwd?: string;
  baseBranch?: string;
  mode?: 'safe' | 'balanced' | 'aggressive';
  config?: ChangeShieldConfig;
}

/**
 * Main orchestration: run the full ChangeShield analysis pipeline.
 */
export async function analyze(options: AnalyzeOptions = {}): Promise<ImpactResult> {
  const cwd = options.cwd ?? process.cwd();

  // Step 1: Find repo root
  const repoRoot = await findRepoRoot(cwd);

  // Step 2: Load config & history
  const config = options.config ?? await loadConfig(repoRoot);
  const db = loadHistory(repoRoot);
  const baseBranch = options.baseBranch ?? config.baseBranch;
  const mode = options.mode ?? 'balanced';
  const modeConfig = config.modes[mode];

  // Step 3: Get changed files from git
  const changeSet = await getChangeSet(repoRoot, baseBranch);

  // Step 4: Discover all test files
  const allTests = await discoverTests(repoRoot, config.testPatterns, config.ignorePatterns);

  // Step 5: Discover all source files for the dependency graph
  const allSourceFiles = await fg(
    [normalizePath(path.join(repoRoot, '**/*.ts')), normalizePath(path.join(repoRoot, '**/*.js'))],
    {
      ignore: config.ignorePatterns.map(p => normalizePath(path.join(repoRoot, p))),
      absolute: true,
      onlyFiles: true,
    }
  );

  // Step 6: Build dependency graph
  const { reverseGraph } = buildDependencyGraph(allSourceFiles, repoRoot);

  // Step 7: Map changed files to affected tests
  const testMappings = mapChangesToTests(
    changeSet.files,
    allTests,
    reverseGraph,
    modeConfig,
    config.sourceRoot,
    config.testRoot
  );

  // Step 8: Separate affected vs skipped tests
  const affectedTests = Array.from(testMappings.values()).map(r => ({
    ...r.test,
    reason: r.reason,
    confidence: r.confidence,
  }));

  const affectedPaths = new Set(affectedTests.map(t => t.relativePath));
  const skippedTests = allTests.filter(t => !affectedPaths.has(t.relativePath));

  const impactPercentage =
    allTests.length > 0
      ? Math.round((affectedTests.length / allTests.length) * 1000) / 10
      : 0;

  // Step 9: Calculate risk
  const { riskScore, risk, breakdown } = calculateRisk(changeSet, affectedTests, allTests, config, db);

  const result: ImpactResult = {
    changeSet,
    config,
    allTests,
    affectedTests,
    skippedTests,
    impactPercentage,
    risk,
    riskScore,
    breakdown,
    mode,
    repoRoot,
  };

  // Write latest analysis to disk for dashboard
  const latestPath = path.join(repoRoot, '.changeshield-latest.json');
  try {
    fs.writeFileSync(latestPath, JSON.stringify(result, null, 2));
  } catch (err) {
    // ignore
  }

  return result;
}

function calculateRisk(
  changeSet: ChangeSet,
  affectedTests: TestFile[],
  allTests: TestFile[],
  config: ChangeShieldConfig,
  db: TestHistoryDatabase
) {
  // Change size factor (max 30 pts)
  const totalLines = changeSet.files.reduce((sum, f) => sum + f.additions + f.deletions, 0);
  let changeSizeScore = 0;
  if (totalLines < 10) changeSizeScore = 5;
  else if (totalLines < 50) changeSizeScore = 15;
  else if (totalLines < 200) changeSizeScore = 25;
  else changeSizeScore = 30;

  // Number of changed files (max 20 pts)
  const fileCount = changeSet.files.length;
  let fileCountScore = 0;
  if (fileCount === 1) fileCountScore = 5;
  else if (fileCount <= 3) fileCountScore = 10;
  else if (fileCount <= 10) fileCountScore = 15;
  else fileCountScore = 20;

  // Critical paths factor (max 25 pts)
  const touchesCritical = changeSet.files.some(f =>
    config.criticalPaths.some(cp => f.relativePath.toLowerCase().includes(cp.toLowerCase()))
  );
  const criticalPathScore = touchesCritical ? 25 : 0;

  // Impact % factor (max 15 pts)
  const impactRatio = allTests.length > 0 ? affectedTests.length / allTests.length : 0;
  const impactRatioScore = Math.round(impactRatio * 15);

  // Test coverage factor (max 10 pts)
  const changedSourceFiles = changeSet.files.filter(
    f => !f.relativePath.includes('.spec.') && !f.relativePath.includes('.test.')
  );
  const coveredFiles = changedSourceFiles.filter(f =>
    affectedTests.some(t =>
      t.relativePath.toLowerCase().includes(f.relativePath.toLowerCase().replace(/\.(ts|js)$/, ''))
    )
  );
  const coverageRatio = changedSourceFiles.length > 0 ? coveredFiles.length / changedSourceFiles.length : 1;
  const coverageScore = Math.round((1 - coverageRatio) * 10);

  // Historical flakiness factor (max 15 pts)
  const flakyCount = affectedTests.filter(t => isTestFlaky(db, t.relativePath)).length;
  const flakyScore = flakyCount > 0 ? Math.min(15, flakyCount * 5) : 0;

  let score = changeSizeScore + fileCountScore + criticalPathScore + impactRatioScore + coverageScore + flakyScore;
  score = Math.min(100, Math.max(0, score));

  let risk: RiskLevel;
  if (score < 25) risk = 'LOW';
  else if (score < 50) risk = 'MEDIUM';
  else if (score < 75) risk = 'HIGH';
  else risk = 'CRITICAL';

  const breakdown = {
    changeSizeScore,
    fileCountScore,
    criticalPathScore,
    impactRatioScore,
    coverageScore,
    flakyScore,
  };

  return { riskScore: score, risk, breakdown };
}
