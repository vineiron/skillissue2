// Mutator (§3.3): the ONLY component that changes skill state. Wraps the
// pinned `skills` CLI via the spike-verified mechanism — one-time npm-prefix
// install, then direct `node cli.mjs` spawns (no shell on any OS, argv-safe).
// NEVER invokes `check` (destructive alias of `update`). Exit codes lie
// (verified: remove can no-op with exit 0) — every mutation verifies its
// expected outcome on disk and reports honestly.
import { access, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnStreaming, type SpawnResult, type StreamLine } from './spawn.js';

export const SKILLS_CLI_PIN = 'skills@1.5.18';

const exists = (p: string) =>
  access(p).then(
    () => true,
    () => false,
  );

export interface EnsureCliOptions {
  /** Pin override — bump only alongside re-running the spike suites (AGENTS.md). */
  pin?: string;
  timeoutMs?: number;
  /** Absolute path to npm (probed via login shell in the app; default relies on PATH). */
  npmPath?: string;
}

/** Entry path of the pinned CLI inside an app-managed prefix dir. */
export function cliEntryPath(prefixDir: string): string {
  return join(prefixDir, 'node_modules', 'skills', 'bin', 'cli.mjs');
}

/**
 * One-time install of the pinned CLI into the app-managed prefix.
 * npm itself needs a shell on Windows (.cmd shim); the CLI runs shell-free.
 */
export async function ensureCliInstalled(
  prefixDir: string,
  opts: EnsureCliOptions = {},
): Promise<string> {
  const entry = cliEntryPath(prefixDir);
  if (await exists(entry)) return entry;
  await mkdir(prefixDir, { recursive: true });
  const res = await spawnStreaming(
    opts.npmPath ?? 'npm',
    ['install', '--prefix', prefixDir, '--no-audit', '--no-fund', opts.pin ?? SKILLS_CLI_PIN],
    { shell: process.platform === 'win32', timeoutMs: opts.timeoutMs ?? 300_000 },
  );
  if (res.code !== 0 || !(await exists(entry))) {
    throw new Error(`skills CLI install failed (exit ${res.code}); entry missing at ${entry}`);
  }
  return entry;
}

export interface CliCallOptions {
  cwd: string;
  timeoutMs?: number;
  onLine?: (line: StreamLine) => void;
  /**
   * Node executable to run the CLI with. Defaults to process.execPath, which
   * is correct in tests/headless Node but WRONG inside Electron (that's the
   * Electron binary, and the runAsNode fuse is disabled) — the app must pass
   * the user's probed Node here.
   */
  nodePath?: string;
}

/** Direct, shell-free invocation of the installed CLI. */
export function runSkillsCli(
  entry: string,
  args: string[],
  opts: CliCallOptions,
): Promise<SpawnResult> {
  return spawnStreaming(opts.nodePath ?? process.execPath, [entry, ...args], {
    cwd: opts.cwd,
    timeoutMs: opts.timeoutMs ?? 180_000,
    shell: false,
    ...(opts.onLine ? { onLine: opts.onLine } : {}),
  });
}

export interface MutationReport {
  op: 'add' | 'remove' | 'update';
  args: string[];
  result: SpawnResult;
  /** Did the disk state match the operation's expected outcome? */
  verified: boolean;
  notes: string[];
}

export interface AddParams {
  entry: string;
  nodePath?: string;
  projectDir: string;
  source: string;
  skills: string[];
  agents: string[];
  timeoutMs?: number;
  onLine?: (line: StreamLine) => void;
}

export async function addSkills(p: AddParams): Promise<MutationReport> {
  const args = [
    'add',
    p.source,
    ...p.skills.flatMap((s) => ['-s', s]),
    ...p.agents.flatMap((a) => ['-a', a]),
    '-y',
  ];
  const result = await runSkillsCli(p.entry, args, {
    cwd: p.projectDir,
    ...(p.timeoutMs !== undefined ? { timeoutMs: p.timeoutMs } : {}),
    ...(p.onLine ? { onLine: p.onLine } : {}),
    ...(p.nodePath !== undefined ? { nodePath: p.nodePath } : {}),
  });

  const notes: string[] = [];
  let verified = result.code === 0;
  for (const skill of p.skills) {
    const canonical = join(p.projectDir, '.agents', 'skills', skill, 'SKILL.md');
    if (await exists(canonical)) {
      notes.push(`${skill}: canonical SKILL.md present`);
    } else {
      verified = false;
      notes.push(`${skill}: NOT found at ${canonical} despite exit ${result.code}`);
    }
  }
  return { op: 'add', args, result, verified, notes };
}

export interface RemoveParams {
  entry: string;
  nodePath?: string;
  projectDir: string;
  skills: string[];
  /** Specific agents, or 'all' to clear placements AND the canonical folder. */
  agents: string[] | 'all';
  /** Placement paths expected to disappear (from the pre-mutation scan). */
  expectGonePaths?: string[];
  /**
   * Canonical paths of skills that must SURVIVE this removal (the project's
   * other skills). Over-removal tripwire — added after incident .plans/06,
   * where a misunderstood --all flag removed every skill in a project.
   */
  expectSurvivePaths?: string[];
  timeoutMs?: number;
  onLine?: (line: StreamLine) => void;
}

export async function removeSkills(p: RemoveParams): Promise<MutationReport> {
  // VERIFIED SEMANTICS (src/remove.ts, .plans/06): skill names are POSITIONAL
  // (remove has no -s flag — it gets silently ignored); omitting -a targets
  // ALL agents and removes the canonical folder; `--all` means "remove EVERY
  // installed skill" and must never be emitted.
  const args = [
    'remove',
    ...p.skills,
    ...(p.agents === 'all' ? [] : p.agents.flatMap((a) => ['-a', a])),
    '-y',
  ];
  const result = await runSkillsCli(p.entry, args, {
    cwd: p.projectDir,
    ...(p.timeoutMs !== undefined ? { timeoutMs: p.timeoutMs } : {}),
    ...(p.onLine ? { onLine: p.onLine } : {}),
    ...(p.nodePath !== undefined ? { nodePath: p.nodePath } : {}),
  });

  const notes: string[] = [];
  let verified = result.code === 0;

  if (p.agents === 'all') {
    for (const skill of p.skills) {
      const canonical = join(p.projectDir, '.agents', 'skills', skill);
      if (await exists(canonical)) {
        verified = false;
        notes.push(
          `${skill}: canonical folder STILL EXISTS after remove --all (exit ${result.code} — exit codes lie, .plans/02)`,
        );
      } else {
        notes.push(`${skill}: canonical folder removed`);
      }
    }
  }
  for (const path of p.expectGonePaths ?? []) {
    if (await exists(path)) {
      verified = false;
      notes.push(`placement STILL EXISTS: ${path} (known CLI no-op mode, .plans/02)`);
    } else {
      notes.push(`placement removed: ${path}`);
    }
  }
  for (const path of p.expectSurvivePaths ?? []) {
    if (!(await exists(path))) {
      verified = false;
      notes.push(
        `COLLATERAL REMOVAL: ${path} disappeared — this operation touched skills it should not have`,
      );
    }
  }
  return { op: 'remove', args, result, verified, notes };
}

export interface UpdateParams {
  entry: string;
  nodePath?: string;
  projectDir: string;
  /** Restrict to specific skills (recommended — review-then-update, D8). */
  skills: string[];
  timeoutMs?: number;
  onLine?: (line: StreamLine) => void;
}

/** Runs `update` (never `check`). Caller re-scans + re-baselines afterwards. */
export async function updateSkills(p: UpdateParams): Promise<MutationReport> {
  const args = ['update', ...p.skills, '-y'];
  const result = await runSkillsCli(p.entry, args, {
    cwd: p.projectDir,
    ...(p.timeoutMs !== undefined ? { timeoutMs: p.timeoutMs } : {}),
    ...(p.onLine ? { onLine: p.onLine } : {}),
    ...(p.nodePath !== undefined ? { nodePath: p.nodePath } : {}),
  });
  const notes: string[] = [];
  let verified = result.code === 0;
  for (const skill of p.skills) {
    const canonical = join(p.projectDir, '.agents', 'skills', skill, 'SKILL.md');
    if (!(await exists(canonical))) {
      verified = false;
      notes.push(`${skill}: canonical SKILL.md missing after update`);
    }
  }
  return { op: 'update', args, result, verified, notes };
}
