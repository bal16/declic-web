#!/usr/bin/env bun
/**
 * Coverage gate: every tested app must reach the minimum line coverage,
 * with no invisible files.
 *
 * Usage:
 *   bun scripts/check-coverage.ts [--min 90]
 *
 * For each app it runs `bun test --coverage` (lcov reporter) with repo
 * env scrubbed (hermetic: dummy-asserting tests must not see real
 * values), parses the per-line hits itself (DA/FNDA records — no trust
 * in reporter summaries), compares the `src/` glob against the report's
 * `SF` records (Approach B: files never loaded count as missing), and
 * prints a table. A crashing app never aborts the remaining apps.
 * Exits non-zero on threshold miss or missing files.
 * Used by the release workflow as a hard gate; run locally anytime.
 */

import { $, Glob } from 'bun';

const APPS = ['apps/api', 'apps/worker', 'apps/web'];
const DEFAULT_MIN = 90;

// Single source for "not unit-coverable" files, shared with docs
// (testing guide §10) and any future loader test. A file matching any
// entry is invisible to the missing-files check by team decision.
export interface CoverageExclude {
  match: (file: string) => boolean;
  reason: string;
}
export const COVERAGE_EXCLUDES: CoverageExclude[] = [
  {
    match: (f) => f.endsWith('.test.ts') || f.endsWith('.test.tsx'),
    reason: 'co-located tests, not source',
  },
  {
    match: (f) => f.endsWith('.d.ts'),
    reason: 'type declarations carry no runtime lines',
  },
  {
    match: (f) => f.endsWith('.gen.ts'),
    reason: 'generated (routeTree), covered by build existence',
  },
  {
    match: (f) => f === 'src/main.ts',
    reason: 'untestable process bootstrap',
  },
  {
    match: (f) => f === 'src/docs.ts',
    reason: 'wiring covered by docs e2e, not unit',
  },
  {
    match: (f) => f.includes('/routes/'),
    reason: 'e2e-guarded route (pages.e2e), not unit territory',
  },
];

interface Totals {
  linesFound: number;
  linesHit: number;
  funcsFound: number;
  funcsHit: number;
}

/**
 * Parse lcov text into hit/found totals, counting DA (line) and
 * FNDA (function) records directly instead of trusting reporter summaries.
 */
export function parseLcov(text: string): Totals {
  // Step 1: accumulate per-line (DA) and per-function (FNDA) hits.
  // DA format is `DA:<line>,<hits>`; FNDA is `FNDA:<hits>,<name>`.
  const totals: Totals = {
    linesFound: 0,
    linesHit: 0,
    funcsFound: 0,
    funcsHit: 0,
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('DA:')) {
      const hits = Number(line.slice(3).split(',')[1] ?? 0);
      totals.linesFound += 1;
      if (hits > 0) totals.linesHit += 1;
    } else if (line.startsWith('FNDA:')) {
      const hits = Number(line.slice(5).split(',')[0] ?? 0);
      totals.funcsFound += 1;
      if (hits > 0) totals.funcsHit += 1;
    }
  }
  return totals;
}

/**
 * Files present on disk but absent from the lcov report were never
 * loaded during tests: invisible 0% coverage. Pure list comparison,
 * no code is executed.
 */
export function findMissingFiles(
  all: string[],
  covered: Set<string>,
): string[] {
  return all.filter((file) => !covered.has(file));
}

/** Percentage helper: empty files count as fully covered, never NaN. */
function pct(hit: number, found: number): number {
  if (found === 0) return 100;
  return (hit / found) * 100;
}

// Env keys scrubbed from the spawn so test processes never inherit real
// values (root .env auto-loads otherwise): dummy-asserting tests would see
// production values and fail. setupTestEnv() dummies fill the gap.
const SCRUBBED_ENV_KEYS = [
  'DATABASE_URL',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'POSTGRES_DB',
  'REDIS_URL',
  'MINIO_ROOT_USER',
  'MINIO_ROOT_PASSWORD',
  'S3_BUCKET',
  'S3_ENDPOINT',
  'S3_ACCESS_KEY',
  'S3_SECRET_KEY',
  'S3_FORCE_PATH_STYLE',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'VITE_API_URL',
  'VITE_BETTER_AUTH_URL',
  'VITE_GOOGLE_CLIENT_ID',
  'VITE_GITHUB_CLIENT_ID',
];

/** Run one app's coverage suite hermetically (see SCRUBBED_ENV_KEYS). */
async function runAppCoverage(app: string): Promise<void> {
  // Run inside the app dir so coverage/ lands next to the code it covers.
  await $`env ${SCRUBBED_ENV_KEYS.flatMap((k) => ['-u', k])} bun test --coverage --coverage-reporter=lcov --coverage-reporter=text src/`.cwd(
    app,
  );
}

/**
 * Parse one app's lcov report: threshold check plus the missing-files
 * check (Approach B). Only `src/`-scoped SF records count — helpers and
 * packages pulled in via imports would otherwise overstate coverage.
 * Returns whether the app passes.
 */
async function countAppCoverage(app: string, min: number): Promise<boolean> {
  const lcovFile = Bun.file(`${app}/coverage/lcov.info`);
  if (!(await lcovFile.exists())) {
    console.log(`${app}: no lcov report (run crashed before writing)`);
    return false;
  }
  const lcov = await lcovFile.text();
  const covered = new Set<string>();
  for (const raw of lcov.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('SF:')) continue;
    const path = line.slice(3).trim();
    if (path.startsWith('src/')) covered.add(path);
  }
  console.log(`${app}: files in report = ${covered.size}`);
  const glob = new Glob(`src/**/*.{ts,tsx}`);
  const all: string[] = [];
  for await (const file of glob.scan({ cwd: app })) {
    if (COVERAGE_EXCLUDES.some((e) => e.match(file))) continue;
    all.push(file);
  }
  const missing = findMissingFiles(all, covered);
  console.log(`${app}: on disk = ${all.length}, missing = ${missing.length}`);

  let ok = true;
  if (missing.length > 0) {
    ok = false;
    console.log(`${app}: files with zero covering tests:`);
    for (const file of missing) console.log(`  - ${file}`);
  }

  const t = parseLcov(lcov);
  const lines = pct(t.linesHit, t.linesFound);
  const funcs = pct(t.funcsHit, t.funcsFound);
  if (lines < min) ok = false;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} ${app}: lines ${lines.toFixed(1)}% ` +
      `(${t.linesHit}/${t.linesFound}), funcs ${funcs.toFixed(1)}% ` +
      `(${t.funcsHit}/${t.funcsFound}) [min ${min}%]`,
  );
  return ok;
}

/** CLI entry: parse --min, gate every app, exit non-zero on failure. */
async function main(): Promise<void> {
  // Step 1: resolve the minimum threshold (flag wins, default 90).
  const flagIndex = process.argv.indexOf('--min');
  const min =
    flagIndex !== -1 ? Number(process.argv[flagIndex + 1]) : DEFAULT_MIN;
  if (!Number.isFinite(min) || min < 0 || min > 100) {
    console.error(`error: --min must be a number between 0 and 100`);
    process.exit(2);
  }

  let failed = false;
  // Step 2: run coverage per app and compare against the minimum.
  // Each app is evaluated independently: a crashing app must not abort
  // the remaining apps — record and continue, fail at the end.
  for (const app of APPS) {
    try {
      await runAppCoverage(app);
    } catch (err) {
      failed = true;
      console.log(`${app}: coverage run crashed — skipped`);
      console.log(
        `  (${err instanceof Error ? err.message.split('\n')[0] : String(err)})`,
      );
      continue;
    }
    const counted = countAppCoverage(app, min);
    if (!(await counted)) failed = true;
  }

  // Step 3: fail the gate when any app fell below the minimum.
  if (failed) {
    console.error(
      `\ncoverage gate failed: threshold miss or files with zero covering tests (see above)`,
    );
    process.exit(1);
  }
  console.log(`\ncoverage gate passed: all apps >= ${min}% lines`);
}

if (import.meta.main) {
  await main();
}
