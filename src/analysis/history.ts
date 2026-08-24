import fs from 'fs';
import path from 'path';

export interface TestExecutionRecord {
  timestamp: string;
  durationMs: number;
  passed: boolean;
  commit: string;
}

export interface TestHistoryEntry {
  testPath: string;
  executions: TestExecutionRecord[];
  averageDurationMs: number;
  failureCount: number;
  totalRuns: number;
  failureRate: number;
  isFlaky: boolean;
}

export interface TestHistoryDatabase {
  version: number;
  tests: Record<string, TestHistoryEntry>;
}

const HISTORY_FILE = '.changeshield-history.json';
const MAX_HISTORY_PER_TEST = 50;

/**
 * Load the historical test data from the repository root.
 */
export function loadHistory(repoRoot: string): TestHistoryDatabase {
  const historyPath = path.join(repoRoot, HISTORY_FILE);
  if (!fs.existsSync(historyPath)) {
    return { version: 1, tests: {} };
  }

  try {
    const data = fs.readFileSync(historyPath, 'utf-8');
    return JSON.parse(data) as TestHistoryDatabase;
  } catch {
    return { version: 1, tests: {} };
  }
}

/**
 * Save the historical test data.
 */
export function saveHistory(repoRoot: string, db: TestHistoryDatabase): void {
  const historyPath = path.join(repoRoot, HISTORY_FILE);
  fs.writeFileSync(historyPath, JSON.stringify(db, null, 2));
}

/**
 * Record a new test execution result.
 */
export function recordTestExecution(
  db: TestHistoryDatabase,
  testPath: string,
  passed: boolean,
  durationMs: number,
  commit: string
): void {
  if (!db.tests[testPath]) {
    db.tests[testPath] = {
      testPath,
      executions: [],
      averageDurationMs: 0,
      failureCount: 0,
      totalRuns: 0,
      failureRate: 0,
      isFlaky: false,
    };
  }

  const entry = db.tests[testPath];
  
  entry.executions.unshift({
    timestamp: new Date().toISOString(),
    durationMs,
    passed,
    commit,
  });

  // Keep only the most recent N executions
  if (entry.executions.length > MAX_HISTORY_PER_TEST) {
    entry.executions = entry.executions.slice(0, MAX_HISTORY_PER_TEST);
  }

  // Recalculate metrics
  entry.totalRuns = entry.executions.length;
  entry.failureCount = entry.executions.filter(e => !e.passed).length;
  entry.failureRate = entry.failureCount / entry.totalRuns;
  
  const totalDuration = entry.executions.reduce((sum, e) => sum + e.durationMs, 0);
  entry.averageDurationMs = totalDuration / entry.totalRuns;

  // A test is considered flaky if it has failed at least once in the last 10 runs,
  // but also passed at least once.
  const recentRuns = entry.executions.slice(0, 10);
  const recentFailures = recentRuns.filter(e => !e.passed).length;
  entry.isFlaky = recentFailures > 0 && recentFailures < recentRuns.length;
}

/**
 * Check if a test is considered historically flaky or high risk.
 */
export function isTestFlaky(db: TestHistoryDatabase, testPath: string): boolean {
  return db.tests[testPath]?.isFlaky ?? false;
}
