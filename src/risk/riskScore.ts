import type { ImpactResult, RiskLevel } from '../analysis/impactAnalyzer.js';
import type { TestFile } from '../analysis/testDiscovery.js';

import { loadHistory, isTestFlaky } from '../analysis/history.js';

export interface RiskScoreBreakdown {
  changeSizeScore: number;
  fileCountScore: number;
  criticalPathScore: number;
  impactRatioScore: number;
  coverageScore: number;
  flakyScore: number;
  totalScore: number;
  level: RiskLevel;
}

export function getRiskBreakdown(result: ImpactResult): RiskScoreBreakdown {
  return {
    ...result.breakdown,
    totalScore: result.riskScore,
    level: result.risk,
  };
}

export function getRiskEmoji(risk: RiskLevel): string {
  switch (risk) {
    case 'LOW': return '🟢';
    case 'MEDIUM': return '🟡';
    case 'HIGH': return '🟠';
    case 'CRITICAL': return '🔴';
  }
}

export function getRiskBar(score: number): string {
  const filled = Math.round(score / 10);
  const empty = 10 - filled;
  return '█'.repeat(filled) + '░'.repeat(empty);
}

export function buildRunCommands(
  affectedTests: Array<TestFile & { reason: string; confidence: string }>,
  repoRoot: string
): { vitest: string | null; playwright: string | null } {
  const vitestFiles = affectedTests
    .filter(t => t.framework === 'vitest' || t.framework === 'unknown')
    .map(t => t.relativePath);

  const playwrightFiles = affectedTests
    .filter(t => t.framework === 'playwright')
    .map(t => t.relativePath);

  const vitest =
    vitestFiles.length > 0
      ? `vitest run -c vitest.changeshield.config.ts`
      : null;

  const playwright =
    playwrightFiles.length > 0
      ? `npx playwright test -c playwright.changeshield.config.ts`
      : null;

  return { vitest, playwright };
}
