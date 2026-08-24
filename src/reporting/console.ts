import chalk, { type Chalk } from 'chalk';
import type { ImpactResult } from '../analysis/impactAnalyzer.js';
import { getRiskBreakdown, getRiskEmoji, getRiskBar, buildRunCommands } from '../risk/riskScore.js';

const SHIELD = `
  ██████╗██╗  ██╗ █████╗ ███╗   ██╗ ██████╗ ███████╗
 ██╔════╝██║  ██║██╔══██╗████╗  ██║██╔════╝ ██╔════╝
 ██║     ███████║███████║██╔██╗ ██║██║  ███╗█████╗  
 ██║     ██╔══██║██╔══██║██║╚██╗██║██║   ██║██╔══╝  
 ╚██████╗██║  ██║██║  ██║██║ ╚████║╚██████╔╝███████╗
  ╚═════╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═══╝ ╚═════╝ ╚══════╝
 ███████╗██╗  ██╗██╗███████╗██╗     ██████╗          
 ██╔════╝██║  ██║██║██╔════╝██║     ██╔══██╗         
 ███████╗███████║██║█████╗  ██║     ██║  ██║         
 ╚════██║██╔══██║██║██╔══╝  ██║     ██║  ██║         
 ███████║██║  ██║██║███████╗███████╗██████╔╝         
 ╚══════╝╚═╝  ╚═╝╚═╝╚══════╝╚══════╝╚═════╝          
`;

function hr(char = '─', width = 60): string {
  return char.repeat(width);
}

function badge(text: string, color: any): string {
  return color.bold(` ${text} `);
}

export function printConsoleReport(result: ImpactResult): void {
  const {
    changeSet,
    allTests,
    affectedTests,
    skippedTests,
    impactPercentage,
    risk,
    riskScore,
    mode,
  } = result;

  const breakdown = getRiskBreakdown(result);
  const riskColor =
    risk === 'LOW' ? chalk.green
    : risk === 'MEDIUM' ? chalk.yellow
    : risk === 'HIGH' ? chalk.red
    : chalk.bgRed.white;

  // Banner
  console.log(chalk.cyan(SHIELD));
  console.log(chalk.gray(`  🛡️  Intelligent Test Impact Analysis  v0.1.0`));
  console.log(chalk.gray(`  Mode: ${mode.toUpperCase()}  |  Branch: ${changeSet.branch}  |  Base: ${changeSet.baseBranch}`));
  console.log('');

  // Changed files
  console.log(chalk.bold.white('Changed Files:'));
  console.log(chalk.gray(hr()));
  if (changeSet.files.length === 0) {
    console.log(chalk.gray('  No changes detected.'));
  } else {
    for (const f of changeSet.files) {
      const statusIcon =
        f.status === 'added' ? chalk.green('+')
        : f.status === 'deleted' ? chalk.red('-')
        : chalk.yellow('~');
      const linesInfo = f.additions + f.deletions > 0
        ? chalk.gray(` (+${f.additions} -${f.deletions})`)
        : '';
      console.log(`  ${statusIcon} ${chalk.white(f.relativePath)}${linesInfo}`);
    }
  }
  console.log('');

  // Affected tests
  console.log(chalk.bold.white('Affected Tests:'));
  console.log(chalk.gray(hr()));
  if (affectedTests.length === 0) {
    console.log(chalk.gray('  No affected tests found.'));
  } else {
    for (const test of affectedTests) {
      const confColor =
        test.confidence === 'high' ? chalk.green
        : test.confidence === 'medium' ? chalk.yellow
        : chalk.gray;
      const fwIcon = test.framework === 'playwright' ? '🎭' : test.framework === 'vitest' ? '⚡' : '🧪';
      console.log(
        `  ${chalk.green('✓')} ${fwIcon} ${chalk.white(test.relativePath)} ${confColor(`[${test.confidence}]`)}`
      );
      console.log(`     ${chalk.gray(test.reason)}`);
    }
  }
  console.log('');

  // Summary box
  console.log(chalk.gray(hr('═')));
  console.log('');
  const ciReduction = (100 - impactPercentage).toFixed(1);

  console.log(
    `  ${chalk.bold('Tests discovered:')}  ${chalk.cyan(allTests.length.toString())}`
  );
  console.log(
    `  ${chalk.bold('Tests selected:')}    ${chalk.green(affectedTests.length.toString())}`
  );
  console.log(
    `  ${chalk.bold('Tests skipped:')}     ${chalk.gray(skippedTests.length.toString())}`
  );
  console.log('');
  console.log(
    `  ${chalk.bold('Impact:')}            ${chalk.yellow(impactPercentage + '%')} of all tests`
  );
  console.log(
    `  ${chalk.bold('CI reduction:')}      ${chalk.green.bold(ciReduction + '%')} fewer tests to run`
  );
  console.log('');

  // Risk
  console.log(chalk.gray(hr()));
  console.log('');
  console.log(`  ${chalk.bold('Risk Analysis:')}`);
  console.log('');
  console.log(`    Change size:       ${chalk.gray(breakdown.changeSizeScore + '/30 pts')}`);
  console.log(`    File count:        ${chalk.gray(breakdown.fileCountScore + '/20 pts')}`);
  console.log(`    Critical paths:    ${chalk.gray(breakdown.criticalPathScore + '/25 pts')}`);
  console.log(`    Test impact ratio: ${chalk.gray(breakdown.impactRatioScore + '/15 pts')}`);
  console.log(`    Coverage gap:      ${chalk.gray(breakdown.coverageScore + '/10 pts')}`);
  console.log(`    Historical flaky:  ${chalk.gray(breakdown.flakyScore + '/15 pts')}`);
  console.log('');
  console.log(`    ${chalk.bold('Overall risk:')}   ${riskColor(getRiskBar(riskScore))} ${riskScore}/100`);
  console.log(`                     ${getRiskEmoji(risk)} ${riskColor.bold(risk)}`);
  console.log('');

  // Run commands
  const cmds = buildRunCommands(affectedTests, result.repoRoot);
  if (cmds.vitest || cmds.playwright) {
    console.log(chalk.gray(hr()));
    console.log('');
    console.log(chalk.bold.white('To run affected tests:'));
    console.log('');
    if (cmds.vitest) {
      console.log(`  ${chalk.cyan('Vitest:')}`);
      console.log(`    ${chalk.gray(cmds.vitest)}`);
      console.log('');
    }
    if (cmds.playwright) {
      console.log(`  ${chalk.cyan('Playwright:')}`);
      console.log(`    ${chalk.gray(cmds.playwright)}`);
      console.log('');
    }
  }

  console.log(chalk.gray(hr('═')));
  console.log('');
}
