// Scanner (architecture §3.1): read-only enumeration of skills across a
// registered project dir (with monorepo descent) or the global scope.
// Produces an immutable snapshot; never writes anything anywhere.
import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { CANONICAL_PROJECT_DIR, LINK_AGENTS } from './agents.js';
import { parseSkillMd, referencedPaths, type ParsedSkillMd } from './frontmatter.js';
import { computeSkillFolderHash } from './hash.js';
import {
  lockToken,
  readGlobalLock,
  readProjectLock,
  type GlobalLockEntry,
  type LockRead,
  type ProjectLockEntry,
} from './lockfiles.js';
import type { Placement, Scope } from './model.js';

export interface ScannedSkill {
  /** Directory name (the identity agents use). */
  name: string;
  /** Directory-qualified alias for monorepo-nested skills, e.g. "apps/web:deploy". */
  alias?: string;
  scope: Scope;
  canonicalPath: string;
  /** Posix relative path of the containing package ('' at project root). */
  containerRel: string;
  contentHash: string;
  hasSkillMd: boolean;
  skillMd: ParsedSkillMd | null;
  nameDirMismatch: boolean;
  missingRefs: string[];
  placements: Placement[];
  /** agentId → content hash of that agent's real-copy directory. */
  copyHashes: Record<string, string>;
  provenance?: {
    lock: 'project' | 'global';
    entry: ProjectLockEntry | GlobalLockEntry;
    token: string | null;
  };
}

export interface BrokenLink {
  agent: string;
  path: string;
  target: string;
}

export interface ProjectScan {
  root: string;
  repoRoot: string | null;
  skills: ScannedSkill[];
  brokenLinks: BrokenLink[];
  lock: LockRead<ProjectLockEntry>;
  /** Lock entries with no corresponding skill on disk (verified CLI behavior). */
  orphanedLockEntries: string[];
}

export interface GlobalScan {
  home: string;
  skills: ScannedSkill[];
  brokenLinks: BrokenLink[];
  lock: LockRead<GlobalLockEntry>;
  orphanedLockEntries: string[];
}

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  'release',
  'coverage',
  '__pycache__',
]);
const MAX_DEPTH = 5;

const toPosix = (p: string) => p.split(sep).join('/');

export async function scanProject(projectDir: string): Promise<ProjectScan> {
  const root = resolve(projectDir);
  const repoRoot = await findRepoRoot(root);
  const lock = await readProjectLock(root);

  const skills: ScannedSkill[] = [];
  const brokenLinks: BrokenLink[] = [];

  const containers = await findContainers(root);
  for (const container of containers) {
    const containerRel = toPosix(relative(root, container));
    await scanContainer(container, containerRel, 'project', skills, brokenLinks);
  }

  attachProvenance(skills, lock, 'project');
  const orphanedLockEntries =
    lock.status === 'ok'
      ? Object.keys(lock.entries).filter((n) => !skills.some((s) => s.name === n))
      : [];

  return { root, repoRoot, skills, brokenLinks, lock, orphanedLockEntries };
}

export interface GlobalScanOptions {
  home: string;
  /** Override for the global lockfile path (default: <home>/.agents/.skill-lock.json). */
  globalLockPath?: string;
}

export async function scanGlobal(opts: GlobalScanOptions): Promise<GlobalScan> {
  const home = resolve(opts.home);
  const lock = await readGlobalLock(
    opts.globalLockPath ?? join(home, '.agents', '.skill-lock.json'),
  );

  const skills: ScannedSkill[] = [];
  const brokenLinks: BrokenLink[] = [];
  await scanContainer(home, '', 'global', skills, brokenLinks);

  attachProvenance(skills, lock, 'global');
  const orphanedLockEntries =
    lock.status === 'ok'
      ? Object.keys(lock.entries).filter((n) => !skills.some((s) => s.name === n))
      : [];

  return { home, skills, brokenLinks, lock, orphanedLockEntries };
}

/** Container dirs that may hold agent skill dirs: root + nested packages (monorepos). */
async function findContainers(root: string): Promise<string[]> {
  const out: string[] = [root];
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue; // never follow symlinked dirs (cycle safety)
      if (e.name.startsWith('.') || IGNORE_DIRS.has(e.name)) continue;
      const sub = join(dir, e.name);
      out.push(sub);
      await walk(sub, depth + 1);
    }
  };
  await walk(root, 1);
  return out;
}

async function scanContainer(
  container: string,
  containerRel: string,
  scope: Scope,
  skills: ScannedSkill[],
  brokenLinks: BrokenLink[],
): Promise<void> {
  const canonicalDir =
    scope === 'project'
      ? join(container, CANONICAL_PROJECT_DIR)
      : join(container, '.agents', 'skills');
  const canonicalNames = new Set<string>();

  for (const name of await listSubdirs(canonicalDir)) {
    canonicalNames.add(name);
    skills.push(await readSkill(join(canonicalDir, name), name, scope, containerRel));
  }

  for (const agent of LINK_AGENTS) {
    const rel = scope === 'project' ? agent.projectDir : agent.globalDir;
    if (!rel) continue;
    const agentDir = join(container, rel);
    for (const name of await listSubdirs(agentDir, { includeSymlinks: true })) {
      const path = join(agentDir, name);
      const st = await lstat(path).catch(() => null);
      if (!st) continue;

      if (st.isSymbolicLink()) {
        const target = await realpath(path).catch(() => null);
        if (target === null) {
          brokenLinks.push({ agent: agent.id, path, target: '(unresolvable)' });
          continue;
        }
        // Compare realpath-to-realpath: tmp/home dirs are often symlinks
        // themselves (macOS /var → /private/var), so string equality on the
        // stored path misses the owner and fabricates duplicate skills.
        let owner: ScannedSkill | undefined;
        for (const s of skills) {
          const sReal = await realpath(s.canonicalPath).catch(() => resolve(s.canonicalPath));
          if (sReal === target) {
            owner = s;
            break;
          }
        }
        if (owner) {
          owner.placements.push({ agent: agent.id, kind: 'symlink', path });
        } else {
          // Symlink to somewhere we don't manage — surface it as its own skill.
          const s = await readSkill(target, name, scope, containerRel);
          s.placements.push({ agent: agent.id, kind: 'symlink', path });
          skills.push(s);
        }
      } else if (st.isDirectory()) {
        if (canonicalNames.has(name)) {
          // Real copy of a canonical skill (Windows --copy reality).
          const owner = skills.find(
            (s) => s.name === name && s.containerRel === containerRel && s.scope === scope,
          )!;
          owner.placements.push({ agent: agent.id, kind: 'copy', path });
          owner.copyHashes[agent.id] = await computeSkillFolderHash(path);
        } else {
          // Standalone install directly in this agent's dir.
          const s = await readSkill(path, name, scope, containerRel);
          s.placements.push({ agent: agent.id, kind: 'direct', path });
          skills.push(s);
        }
      }
    }
  }
}

async function readSkill(
  dir: string,
  name: string,
  scope: Scope,
  containerRel: string,
): Promise<ScannedSkill> {
  const skillMdPath = join(dir, 'SKILL.md');
  const raw = await readFile(skillMdPath, 'utf8').catch(() => null);
  const hasSkillMd = raw !== null;
  let skillMd: ParsedSkillMd | null = null;
  let missingRefs: string[] = [];
  if (raw !== null) {
    skillMd = parseSkillMd(raw);
    const refs = referencedPaths(skillMd.body);
    const missing = await Promise.all(
      refs.map(async (r) => ((await lstat(join(dir, r)).catch(() => null)) ? null : r)),
    );
    missingRefs = missing.filter((r): r is string => r !== null);
  }

  return {
    name,
    ...(containerRel ? { alias: `${containerRel}:${name}` } : {}),
    scope,
    canonicalPath: dir,
    containerRel,
    contentHash: await computeSkillFolderHash(dir),
    hasSkillMd,
    skillMd,
    nameDirMismatch: skillMd?.name !== undefined && skillMd.name !== name,
    missingRefs,
    placements: [],
    copyHashes: {},
  };
}

function attachProvenance(
  skills: ScannedSkill[],
  lock: LockRead<ProjectLockEntry> | LockRead<GlobalLockEntry>,
  kind: 'project' | 'global',
): void {
  if (lock.status !== 'ok') return;
  for (const skill of skills) {
    const entry = lock.entries[skill.name];
    if (entry) {
      skill.provenance = { lock: kind, entry, token: lockToken(entry) };
    }
  }
}

async function listSubdirs(
  dir: string,
  opts: { includeSymlinks?: boolean } = {},
): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() || (opts.includeSymlinks && e.isSymbolicLink()))
      .map((e) => e.name);
  } catch {
    return [];
  }
}

async function findRepoRoot(start: string): Promise<string | null> {
  let dir = start;
  for (;;) {
    if (await lstat(join(dir, '.git')).catch(() => null)) return dir;
    const parent = resolve(dir, '..');
    if (parent === dir) return null;
    dir = parent;
  }
}
