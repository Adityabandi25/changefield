#!/usr/bin/env node
import { Command } from 'commander';
import { analyze } from '../analysis/impactAnalyzer.js';
import { printConsoleReport } from '../reporting/console.js';
import { printJsonReport } from '../reporting/json.js';
import { printMarkdownReport } from '../reporting/markdown.js';
import { isGitRepo } from '../git/files.js';

const program = new Command();

program
  .name('changeshield')
  .description('🛡️ Intelligent test-impact analysis for CI/CD')
  .version('0.1.0');

program
  .command('analyze')
  .description('Analyze git changes and show which tests are affected')
  .option('-b, --base <branch>', 'Base branch to compare against', 'main')
  .option(
    '-m, --mode <mode>',
    'Analysis mode: safe | balanced | aggressive',
    'balanced'
  )
  .option(
    '-f, --format <format>',
    'Output format: console | json | markdown',
    'console'
  )
  .option('--cwd <path>', 'Working directory (defaults to current directory)', process.cwd())
  .action(async (options) => {
    const cwd = options.cwd ?? process.cwd();

    // Validate git repo
    if (!(await isGitRepo(cwd))) {
      console.error('❌ Error: Not a git repository. Run changeshield inside a git repo.');
      process.exit(1);
    }

    // Validate mode
    const validModes = ['safe', 'balanced', 'aggressive'];
    if (!validModes.includes(options.mode)) {
      console.error(`❌ Invalid mode: "${options.mode}". Use: safe, balanced, or aggressive`);
      process.exit(1);
    }

    // Validate format
    const validFormats = ['console', 'json', 'markdown'];
    if (!validFormats.includes(options.format)) {
      console.error(`❌ Invalid format: "${options.format}". Use: console, json, or markdown`);
      process.exit(1);
    }

    try {
      const result = await analyze({
        cwd,
        baseBranch: options.base,
        mode: options.mode as 'safe' | 'balanced' | 'aggressive',
      });

      switch (options.format) {
        case 'json':
          printJsonReport(result);
          break;
        case 'markdown':
          printMarkdownReport(result);
          break;
        default:
          printConsoleReport(result);
      }
    } catch (err) {
      if (err instanceof Error) {
        console.error(`❌ Error: ${err.message}`);
      } else {
        console.error('❌ An unexpected error occurred.');
      }
      process.exit(1);
    }
  });

program
  .command('test')
  .description('Analyze changes and print commands to run affected tests')
  .option('-b, --base <branch>', 'Base branch to compare against', 'main')
  .option(
    '-m, --mode <mode>',
    'Analysis mode: safe | balanced | aggressive',
    'safe'
  )
  .option('--cwd <path>', 'Working directory', process.cwd())
  .action(async (options) => {
    const cwd = options.cwd ?? process.cwd();

    if (!(await isGitRepo(cwd))) {
      console.error('❌ Error: Not a git repository.');
      process.exit(1);
    }

    try {
      const result = await analyze({
        cwd,
        baseBranch: options.base,
        mode: options.mode as 'safe' | 'balanced' | 'aggressive',
      });

      printConsoleReport(result);

      if (result.affectedTests.length === 0) {
        process.exit(0);
      }

      // Dynamically import runner to avoid loading child_process unnecessarily for analyze command
      const { runTests } = await import('../runner/runner.js');
      const runResult = await runTests(result.affectedTests, result.repoRoot);

      if (!runResult.success) {
        console.error('\n❌ Some tests failed.');
        process.exit(1);
      } else {
        console.log('\n✅ All affected tests passed.');
        if (result.risk === 'CRITICAL') {
           console.log('⚠️ Warning: Change is CRITICAL risk, but tests passed.');
        }
      }
    } catch (err) {
      if (err instanceof Error) {
        console.error(`❌ Error: ${err.message}`);
      } else {
        console.error('❌ An unexpected error occurred.');
      }
      process.exit(1);
    }
  });

// Dynamically import to avoid loading child_process unnecessarily
import('./benchmark.js').then(({ registerBenchmarkCommand }) => {
  registerBenchmarkCommand(program);
  program.parse(process.argv);
});
