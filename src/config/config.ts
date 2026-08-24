export interface ModeConfig {
  transitiveDepth: number;
  includeDirectoryMatch: boolean;
  includeNameMatch: boolean;
  includeImportChain: boolean;
}

export interface ChangeShieldConfig {
  testPatterns: string[];
  ignorePatterns: string[];
  sourceRoot: string;
  testRoot: string;
  baseBranch: string;
  modes: {
    safe: ModeConfig;
    balanced: ModeConfig;
    aggressive: ModeConfig;
  };
  criticalPaths: string[];
}

export const defaultConfig: ChangeShieldConfig = {
  testPatterns: ['**/*.spec.ts', '**/*.test.ts'],
  ignorePatterns: ['**/node_modules/**', '**/dist/**', '**/.git/**'],
  sourceRoot: 'src',
  testRoot: 'tests',
  baseBranch: 'main',
  modes: {
    safe: {
      transitiveDepth: 5,
      includeDirectoryMatch: true,
      includeNameMatch: true,
      includeImportChain: true,
    },
    balanced: {
      transitiveDepth: 3,
      includeDirectoryMatch: true,
      includeNameMatch: true,
      includeImportChain: true,
    },
    aggressive: {
      transitiveDepth: 1,
      includeDirectoryMatch: false,
      includeNameMatch: true,
      includeImportChain: true,
    },
  },
  criticalPaths: ['payment', 'auth', 'checkout'],
};

export async function loadConfig(repoRoot: string): Promise<ChangeShieldConfig> {
  const configPaths = [
    `${repoRoot}/changeshield.config.ts`,
    `${repoRoot}/changeshield.config.js`,
    `${repoRoot}/.changeshieldrc`,
  ];

  for (const configPath of configPaths) {
    try {
      const { pathToFileURL } = await import('url');
      const mod = await import(pathToFileURL(configPath).href);
      const userConfig = mod.default ?? mod;
      return { ...defaultConfig, ...userConfig };
    } catch {
      // try next config path
    }
  }

  return defaultConfig;
}
