import fs from 'fs';
import path from 'path';
import { Project, SyntaxKind } from 'ts-morph';
import { normalizePath } from '../git/files.js';

export type DependencyGraph = Map<string, Set<string>>;

const project = new Project({ useInMemoryFileSystem: true });

import * as tsconfigPaths from 'tsconfig-paths';

/**
 * Extract all import paths from a TypeScript/JavaScript file using AST.
 * Returns all raw specifiers (e.g. './utils', '@/payment/service', 'fs').
 */
export function extractImports(filePath: string): string[] {
  let content = '';
  try {
    content = fs.readFileSync(filePath, 'utf-8');
  } catch {
    return [];
  }

  // Create an in-memory source file to analyze AST
  const sourceFile = project.createSourceFile(filePath, content, { overwrite: true });
  const imports: string[] = [];

  // Static imports
  for (const importDecl of sourceFile.getImportDeclarations()) {
    imports.push(importDecl.getModuleSpecifierValue());
  }

  // Re-exports (export * from './file')
  for (const exportDecl of sourceFile.getExportDeclarations()) {
    if (exportDecl.hasModuleSpecifier()) {
      imports.push(exportDecl.getModuleSpecifierValue()!);
    }
  }

  // Dynamic imports & requires
  const calls = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression);
  for (const call of calls) {
    const expr = call.getExpression();
    if (expr.getKind() === SyntaxKind.ImportKeyword || expr.getText() === 'require') {
      const args = call.getArguments();
      if (args.length > 0 && args[0].getKind() === SyntaxKind.StringLiteral) {
        // .getText() includes quotes, so we slice them off
        imports.push(args[0].getText().slice(1, -1));
      }
    }
  }

  // Clean up to save memory
  project.removeSourceFile(sourceFile);

  return [...new Set(imports)];
}

/**
 * Resolve an import specifier to an absolute file path.
 * Handles: .ts, .js, /index.ts extensions.
 */
export function resolveImport(
  importerPath: string,
  specifier: string
): string | null {
  // If it's absolute, base is the specifier. Otherwise relative to importer.
  const base = path.isAbsolute(specifier) ? specifier : path.resolve(path.dirname(importerPath), specifier);

  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}/index.ts`,
    `${base}/index.js`,
    // Handle .js imports that actually point to .ts files
    base.replace(/\.js$/, '.ts'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return normalizePath(candidate);
    }
  }

  return null;
}

/**
 * Build a full dependency graph for the repository.
 *
 * Returns TWO maps:
 * - `forwardGraph`: file → Set of files it imports (A imports B)
 * - `reverseGraph`: file → Set of files that import it (B is imported by A)
 *
 * The reverse graph is used to find "what tests are affected if X changes".
 */
export function buildDependencyGraph(allFiles: string[], repoRoot: string): {
  forwardGraph: DependencyGraph;
  reverseGraph: DependencyGraph;
} {
  const forwardGraph: DependencyGraph = new Map();
  const reverseGraph: DependencyGraph = new Map();

  // Setup tsconfig-paths
  const tsConfig = tsconfigPaths.loadConfig(repoRoot);
  let matchPath: tsconfigPaths.MatchPath | undefined;
  if (tsConfig.resultType === 'success') {
    matchPath = tsconfigPaths.createMatchPath(
      tsConfig.absoluteBaseUrl,
      tsConfig.paths,
      tsConfig.mainFields,
      tsConfig.addMatchAll
    );
  }

  // Initialize all files in both graphs
  for (const file of allFiles) {
    const normalized = normalizePath(file);
    if (!forwardGraph.has(normalized)) forwardGraph.set(normalized, new Set());
    if (!reverseGraph.has(normalized)) reverseGraph.set(normalized, new Set());
  }

  // Build edges
  for (const file of allFiles) {
    const normalized = normalizePath(file);
    const specifiers = extractImports(file);

    for (const specifier of specifiers) {
      let resolved: string | null = null;
      
      if (specifier.startsWith('.')) {
        // Relative import
        resolved = resolveImport(file, specifier);
      } else if (matchPath) {
        // Try resolving via tsconfig paths (e.g. @/utils, ~src/utils)
        const matched = matchPath(specifier, undefined, undefined, ['.ts', '.tsx', '.js', '.jsx', '.json']);
        if (matched) {
          // matched is an absolute path. It might lack an extension, so we pass it to resolveImport as an absolute specifier
          resolved = resolveImport(file, matched);
        }
      }

      if (resolved && forwardGraph.has(resolved)) {
        // normalized imports resolved
        forwardGraph.get(normalized)!.add(resolved);
        // resolved is imported by normalized
        if (!reverseGraph.has(resolved)) reverseGraph.set(resolved, new Set());
        reverseGraph.get(resolved)!.add(normalized);
      }
    }
  }

  return { forwardGraph, reverseGraph };
}

/**
 * Walk the reverse dependency graph from a set of changed files.
 * Returns a map of affected files and their shortest dependency depth.
 * depth 0 = the changed file itself.
 */
export function findDependents(
  changedFiles: string[],
  reverseGraph: DependencyGraph,
  maxDepth: number = 3
): Map<string, number> {
  const affected = new Map<string, number>();
  const queue: Array<{ file: string; depth: number }> = changedFiles.map(f => ({
    file: normalizePath(f),
    depth: 0,
  }));

  while (queue.length > 0) {
    const item = queue.shift()!;
    if (item.depth > maxDepth) continue;
    
    if (affected.has(item.file)) {
      if (item.depth < affected.get(item.file)!) {
        affected.set(item.file, item.depth);
      } else {
        continue;
      }
    } else {
      affected.set(item.file, item.depth);
    }

    const dependents = reverseGraph.get(item.file) ?? new Set();
    for (const dep of dependents) {
      queue.push({ file: dep, depth: item.depth + 1 });
    }
  }

  return affected;
}
