import { Command } from 'commander';
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { analyze } from '../analysis/impactAnalyzer.js';
import { findRepoRoot } from '../git/files.js';
import type { TestFile } from '../analysis/testDiscovery.js';

function runVitestJSON(repoRoot: string, files: string[] = []): Promise<any> {
  return new Promise((resolve) => {
    // Run vitest and output JSON
    const args = ['run', '--reporter=json', ...files];
    const proc = spawn(process.platform === 'win32' ? `npx vitest ${args.join(' ')}` : 'npx', process.platform === 'win32' ? [] : ['vitest', ...args], {
      cwd: repoRoot,
      shell: process.platform === 'win32'
    });

    let stdout = '';
    proc.stdout.on('data', d => stdout += d);

    proc.on('close', () => {
      try {
        // vitest might output non-JSON text before/after JSON (like deprecation warnings)
        // Find the JSON block
        const jsonMatch = stdout.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          resolve(JSON.parse(jsonMatch[0]));
        } else {
          resolve({ testResults: [] });
        }
      } catch {
        resolve({ testResults: [] });
      }
    });
  });
}

function extractFailingTests(vitestResult: any): string[] {
  const failing = [];
  for (const tr of (vitestResult.testResults || [])) {
    if (tr.status === 'failed') {
      // tr.name is absolute path
      failing.push(tr.name);
    }
  }
  return failing;
}

function runCmd(command: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const isWindows = process.platform === 'win32';
    const proc = isWindows
      ? spawn(`${command} ${args.join(' ')}`, { cwd, shell: true })
      : spawn(command, args, { cwd, shell: false });
    
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Command failed with code ${code}`));
    });
  });
}

export function registerBenchmarkCommand(program: Command) {
  program
    .command('benchmark')
    .description('Run mutation testing to calculate Precision and Recall of ChangeShield')
    .option('--cwd <path>', 'Working directory', process.cwd())
    .option('--target <file>', 'Specific file to mutate', 'src/payment/paymentService.ts')
    .action(async (options) => {
      const cwd = options.cwd ?? process.cwd();
      const repoRoot = await findRepoRoot(cwd);
      const targetAbs = path.join(repoRoot, options.target);

      if (!fs.existsSync(targetAbs)) {
        console.error(chalk.red(`Target file not found: ${targetAbs}`));
        process.exit(1);
      }

      console.log(chalk.cyan.bold('\n🔬 Starting ChangeShield Benchmark\n'));
      console.log(`Target: ${chalk.gray(options.target)}`);

      // 1. Save original content
      const originalContent = fs.readFileSync(targetAbs, 'utf-8');

      try {
        // 2. Mutate file
        console.log(chalk.yellow('Injecting mutation and committing...'));
        const mutatedContent = originalContent + `\n// MUTATION INJECTED\nthrow new Error("MUTATION");\n`;
        fs.writeFileSync(targetAbs, mutatedContent);
        
        // Stage the mutation so analyze picks it up
        await runCmd('git', ['add', options.target], repoRoot);

        // 3. Run ALL tests to get Ground Truth
        console.log(chalk.blue('Running ALL tests to establish ground truth...'));
        const startAll = Date.now();
        const allResult = await runVitestJSON(cwd);
        const timeAll = Date.now() - startAll;
        const actualFailingAbsolute = extractFailingTests(allResult);
        const actualFailing = actualFailingAbsolute.map(f => path.relative(repoRoot, f).replace(/\\/g, '/'));
        
        console.log(`Ground truth failing tests: ${chalk.red(actualFailing.length.toString())}`);

        // 4. Run ChangeShield Analyze
        console.log(chalk.blue('Running ChangeShield analysis...'));
        const analyzeResult = await analyze({ cwd });
        const selectedTests = analyzeResult.affectedTests.map(t => t.relativePath);

        console.log(`ChangeShield selected tests: ${chalk.green(selectedTests.length.toString())}`);

        // 5. Run Selected Tests
        console.log(chalk.blue('Running SELECTED tests...'));
        const startSelected = Date.now();
        // Tests returned by analyze are relative to repoRoot, but runVitestJSON is using cwd.
        // Wait, if we pass relative paths from repoRoot to vitest running in cwd, they won't match if cwd != repoRoot!
        // Let's pass absolute paths to vitest.
        const selectedAbsolute = selectedTests.map(t => path.join(repoRoot, t));
        const selectedResult = await runVitestJSON(cwd, selectedAbsolute);
        const timeSelected = Date.now() - startSelected;
        const selectedFailingAbsolute = extractFailingTests(selectedResult);
        const selectedFailing = selectedFailingAbsolute.map(f => path.relative(repoRoot, f).replace(/\\/g, '/'));

        // 6. Calculate Metrics
        const truePositives = actualFailing.filter(f => selectedTests.includes(f));
        const falseNegatives = actualFailing.filter(f => !selectedTests.includes(f));
        const falsePositives = selectedTests.filter(f => !actualFailing.includes(f));

        const recall = actualFailing.length > 0 
          ? (truePositives.length / actualFailing.length) * 100 
          : 100;
          
        const precision = selectedTests.length > 0
          ? (truePositives.length / selectedTests.length) * 100
          : 100;

        const timeSaved = Math.max(0, timeAll - timeSelected);
        const timeSavedPercent = (timeSaved / timeAll) * 100;

        console.log(chalk.cyan('\n📊 Benchmark Results:'));
        console.log('────────────────────────────────────────────────────────────');
        
        if (falseNegatives.length > 0) {
          console.log(chalk.red.bold(`⚠️ WARNING: Missed ${falseNegatives.length} failing tests!`));
          falseNegatives.forEach(f => console.log(chalk.red(`  - ${f}`)));
        } else {
          console.log(chalk.green.bold('✅ Caught all failing tests!'));
        }

        console.log('');
        console.log(`  Recall:    ${recall === 100 ? chalk.green('100%') : chalk.red(recall.toFixed(1) + '%')} (Higher is safer)`);
        console.log(`  Precision: ${chalk.yellow(precision.toFixed(1) + '%')} (Higher is faster)`);
        console.log('');
        console.log(`  Time (All):      ${timeAll}ms`);
        console.log(`  Time (Selected): ${timeSelected}ms`);
        console.log(`  Time Savings:    ${chalk.green(timeSavedPercent.toFixed(1) + '%')}`);
        
        console.log('────────────────────────────────────────────────────────────\n');

      } finally {
        // 7. Restore original state
        console.log(chalk.gray('Restoring original file state...'));
        try {
          await runCmd('git', ['restore', '--staged', options.target], repoRoot);
        } catch {}
        fs.writeFileSync(targetAbs, originalContent);
      }
    });
}
