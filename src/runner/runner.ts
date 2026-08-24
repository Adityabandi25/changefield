import { spawn } from 'child_process';
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';
import type { TestFile } from '../analysis/testDiscovery.js';
import { loadHistory, saveHistory, recordTestExecution } from '../analysis/history.js';
import { simpleGit } from 'simple-git';

export interface RunResults {
  success: boolean;
  vitestExitCode?: number;
  playwrightExitCode?: number;
}

/**
 * Execute a command as a child process, streaming its output.
 */
function runCommand(command: string, args: string[], cwd: string): Promise<number> {
  return new Promise((resolve) => {
    console.log(chalk.gray(`\n> ${command} ${args.join(' ')}\n`));
    
    const isWindows = process.platform === 'win32';
    const proc = isWindows
      ? spawn(`${command} ${args.join(' ')}`, { cwd, stdio: 'inherit', shell: true })
      : spawn(command, args, { cwd, stdio: 'inherit', shell: false });

    proc.on('close', (code) => {
      resolve(code ?? 1);
    });

    proc.on('error', (err) => {
      console.error(chalk.red(`Failed to start process: ${err.message}`));
      resolve(1);
    });
  });
}

/**
 * Run the affected tests using their respective frameworks.
 */
export async function runTests(
  affectedTests: TestFile[],
  repoRoot: string
): Promise<RunResults> {
  const vitestFiles = affectedTests
    .filter(t => t.framework === 'vitest' || t.framework === 'unknown')
    .map(t => t.relativePath);

  const playwrightFiles = affectedTests
    .filter(t => t.framework === 'playwright')
    .map(t => t.relativePath);

  let vitestExitCode: number | undefined;
  let playwrightExitCode: number | undefined;
  let success = true;

  const db = loadHistory(repoRoot);
  const git = simpleGit(repoRoot);
  let commit = 'unknown';
  try {
    commit = (await git.revparse(['HEAD'])).trim();
  } catch {
    // Ignore if not a git repo or no commits
  }

  if (vitestFiles.length > 0) {
    console.log(chalk.cyan.bold('\n⚡ Running Vitest Tests...'));
    const start = Date.now();
    
    // Generate temporary config
    const vitestConfigPath = path.join(repoRoot, 'vitest.changeshield.config.ts');
    const vitestConfigContent = `
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ${JSON.stringify(vitestFiles.map(f => f.replace(/\\/g, '/')))}
  }
});`;
    fs.writeFileSync(vitestConfigPath, vitestConfigContent);

    try {
      vitestExitCode = await runCommand('npx', ['vitest', 'run', '-c', 'vitest.changeshield.config.ts'], repoRoot);
    } finally {
      if (fs.existsSync(vitestConfigPath)) fs.unlinkSync(vitestConfigPath);
    }

    const durationMs = Date.now() - start;
    const durationPerTest = Math.round(durationMs / vitestFiles.length);
    const passed = vitestExitCode === 0;
    
    for (const file of vitestFiles) {
      recordTestExecution(db, file, passed, durationPerTest, commit);
    }
    
    if (vitestExitCode !== 0) {
      success = false;
    }
  }

  if (playwrightFiles.length > 0) {
    console.log(chalk.magenta.bold('\n🎭 Running Playwright Tests...'));
    const start = Date.now();
    
    // Generate temporary config
    const pwConfigPath = path.join(repoRoot, 'playwright.changeshield.config.ts');
    const pwConfigContent = `
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testMatch: ${JSON.stringify(playwrightFiles.map(f => f.replace(/\\/g, '/')))}
});`;
    fs.writeFileSync(pwConfigPath, pwConfigContent);

    try {
      playwrightExitCode = await runCommand('npx', ['playwright', 'test', '-c', 'playwright.changeshield.config.ts'], repoRoot);
    } finally {
      if (fs.existsSync(pwConfigPath)) fs.unlinkSync(pwConfigPath);
    }

    const durationMs = Date.now() - start;
    const durationPerTest = Math.round(durationMs / playwrightFiles.length);
    const passed = playwrightExitCode === 0;
    
    for (const file of playwrightFiles) {
      recordTestExecution(db, file, passed, durationPerTest, commit);
    }

    if (playwrightExitCode !== 0) {
      success = false;
    }
  }

  saveHistory(repoRoot, db);

  return {
    success,
    vitestExitCode,
    playwrightExitCode,
  };
}
