import type { ImpactResult } from '../analysis/impactAnalyzer.js';
import { buildRunCommands } from '../risk/riskScore.js';

export function buildJsonReport(result: ImpactResult): object {
  const cmds = buildRunCommands(result.affectedTests, result.repoRoot);

  return {
    version: '0.1.0',
    timestamp: new Date().toISOString(),
    mode: result.mode,
    branch: result.changeSet.branch,
    baseBranch: result.changeSet.baseBranch,
    commit: result.changeSet.commit,
    summary: {
      totalTests: result.allTests.length,
      selectedTests: result.affectedTests.length,
      skippedTests: result.skippedTests.length,
      impactPercentage: result.impactPercentage,
      ciReduction: parseFloat((100 - result.impactPercentage).toFixed(1)),
    },
    risk: {
      level: result.risk,
      score: result.riskScore,
    },
    changedFiles: result.changeSet.files.map(f => ({
      path: f.relativePath,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
      changedLines: f.changedLines,
    })),
    affectedTests: result.affectedTests.map(t => ({
      path: t.relativePath,
      framework: t.framework,
      reason: t.reason,
      confidence: t.confidence,
    })),
    skippedTests: result.skippedTests.map(t => ({
      path: t.relativePath,
      framework: t.framework,
    })),
    runCommands: {
      vitest: cmds.vitest,
      playwright: cmds.playwright,
    },
  };
}

export function printJsonReport(result: ImpactResult): void {
  console.log(JSON.stringify(buildJsonReport(result), null, 2));
}
