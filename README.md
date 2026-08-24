# 🛡️ ChangeShield

> **Intelligent test-impact analysis for CI/CD.**

ChangeShield analyzes your Git diff and automatically selects only the tests most likely to be affected by your changes — dramatically reducing CI runtime without sacrificing coverage confidence.

```
Code change
      ↓
Analyze Git diff
      ↓
Find affected source files
      ↓
Find tests related to those files (import graph + naming rules)
      ↓
Run only those tests
      ↓
Generate report
```

---

## ⚡ Quick Demo

```bash
# Inside any git repo with TypeScript tests
git checkout -b feature/payment-change
# Modify src/payment/paymentService.ts
npx tsx src/cli/index.ts analyze
```

Output:
```
🛡️ ChangeShield v0.1.0

Changed Files:
─────────────────────────────────────────────────────────────
  ~ src/payment/paymentService.ts (+12 -3)

Affected Tests:
─────────────────────────────────────────────────────────────
  ✓ ⚡ tests/payment/paymentService.spec.ts   [high]
     Name match: paymentService.ts ↔ paymentService.spec.ts
  ✓ ⚡ tests/checkout/checkoutService.spec.ts [high]
     Import chain: test imports (directly or transitively) a changed file

════════════════════════════════════════════════════════════

  Tests discovered:  8
  Tests selected:    2
  Tests skipped:     6

  Impact:            25.0% of all tests
  CI reduction:      75.0% fewer tests to run

─────────────────────────────────────────────────────────────

  Risk Analysis:

    Change size:       15/30 pts
    File count:        5/20 pts
    Critical paths:    25/25 pts
    Test impact ratio: 3/15 pts
    Coverage gap:      0/10 pts

    Overall risk:   ████░░░░░░ 48/100
                     🟡 MEDIUM
```

---

## 🚀 How It Works

### 1. Git Diff Analysis
Runs `git diff <base>...HEAD` and parses changed files with line-level granularity.

### 2. Test Discovery
Discovers all test files using glob patterns (`**/*.spec.ts`, `**/*.test.ts`).

### 3. Dependency Graph
Parses TypeScript/JavaScript import statements to build a directed import graph:
```
paymentService.ts ← checkout.ts ← checkout.spec.ts
```

### 4. Test Mapping — 4 Rules

| Rule | Example |
|------|---------|
| **Name match** | `foo.ts` → `foo.test.ts`, `foo.spec.ts` |
| **Directory match** | `src/payment/*` → `tests/payment/*` |
| **Direct import** | `checkout.spec.ts` imports `checkout.ts` which imports `paymentService.ts` |
| **Transitive** | `A → B → C → test`: if A changes, test is affected |

### 5. Risk Scoring
Scores the change 0–100 based on:
- Change size (lines added/deleted)
- Number of changed files
- Critical path coverage (payment, auth, checkout)
- Impact ratio
- Test coverage gaps

### 6. Reporting
Output as console (colored), JSON (for CI pipelines), or Markdown (for PR comments).

---

## 📦 Installation

```bash
npm install
```

## 🛠️ Commands

### `changeshield analyze`
Analyze git changes and show affected tests.

```bash
npx tsx src/cli/index.ts analyze [options]

Options:
  -b, --base <branch>    Base branch to compare against (default: "main")
  -m, --mode <mode>      safe | balanced | aggressive (default: "balanced")
  -f, --format <format>  console | json | markdown (default: "console")
  --cwd <path>           Working directory
```

### `changeshield test`
Analyze changes and output run commands (safe mode by default).

```bash
npx tsx src/cli/index.ts test [options]
```

---

## 🎯 Modes

| Mode | Transitive Depth | Directory Match | Description |
|------|-----------------|-----------------|-------------|
| `safe` | 5 hops | ✅ | More tests, lower false-negative risk |
| `balanced` | 3 hops | ✅ | Recommended for most teams |
| `aggressive` | 1 hop | ❌ | Maximum test reduction |

---

## 📊 Output Formats

```bash
# Terminal (default)
npx tsx src/cli/index.ts analyze --format=console

# Machine-readable JSON (for CI)
npx tsx src/cli/index.ts analyze --format=json

# GitHub PR comment (Markdown)
npx tsx src/cli/index.ts analyze --format=markdown
```

---

## 🧪 Demo App

A realistic demo app with 8 modules and test files is in `examples/demo-app/`.

```bash
cd examples/demo-app
npm install
git init && git add . && git commit -m "Initial commit"

# Simulate a change
echo "// changed" >> src/payment/paymentService.ts

# Analyze
cd ../..
npx tsx src/cli/index.ts analyze --cwd examples/demo-app
```

---

## 🔬 Testing ChangeShield Itself

```bash
# Run ChangeShield's own unit tests
npm test

# With coverage
npm run test:coverage
```

Tests cover:
- Git diff parsing
- Dependency graph construction
- Test mapping rules (name, directory, import chain, transitive)
- Risk scoring

---

## 🗂️ Project Structure

```
changefield/
├── src/
│   ├── cli/index.ts           # Commander.js CLI
│   ├── git/
│   │   ├── diff.ts            # Git diff → ChangedFile[]
│   │   └── files.ts           # Repo helpers
│   ├── analysis/
│   │   ├── testDiscovery.ts   # Glob-based test discovery
│   │   ├── dependencyGraph.ts # Import graph (forward + reverse)
│   │   ├── testMapper.ts      # 4-rule test mapping
│   │   └── impactAnalyzer.ts  # Full pipeline orchestration
│   ├── risk/
│   │   └── riskScore.ts       # Risk scoring + utilities
│   └── reporting/
│       ├── console.ts         # Rich terminal output
│       ├── json.ts            # JSON output
│       └── markdown.ts        # PR comment output
├── tests/unit/                # ChangeShield's own tests
├── examples/demo-app/         # Demo TypeScript app
├── changeshield.config.ts     # Configuration
└── vitest.config.ts
```

---

## 🗺️ Roadmap

- [x] **MVP** — Git diff, test discovery, dependency graph, CLI output
- [ ] **V1** — Playwright/Vitest subprocess invocation, GitHub Actions workflow
- [ ] **V2** — Docker, JSON/Markdown reports, historical test data
- [ ] **V3** — Benchmarking suite, mutation testing, precision/recall metrics, dashboard

---

## ⚠️ Limitations

- Import analysis is **regex-based** (not TypeScript Compiler API). Dynamic imports with variables are not tracked.
- Does not yet track **runtime dependencies** (e.g. environment variables, database schemas).
- Historical test data not yet persisted.

Being honest about limitations makes the tool more trustworthy.

---

*Built with TypeScript, Node.js, simple-git, Commander.js, Vitest.*
