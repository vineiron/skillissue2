// Defensive readers for the `skills` CLI's two lockfiles (D17/D9):
// undocumented formats that already breaking-changed once (global v<3 wiped).
// Rules: never throw, never write, treat entries as hints — disk is truth.
// Verified schemas: .plans/01, docs/research/skills-cli.md.
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Project lock: `skills-lock.json` at project root, schema version 1. */
export interface ProjectLockEntry {
  source?: string;
  sourceType?: string;
  sourceUrl?: string;
  ref?: string;
  skillPath?: string;
  /**
   * ⚠ Two meanings (verified, .plans/01): disk-path installs = the local
   * folder-content hash (reproducible via computeSkillFolderHash); blob-path
   * installs = the skills.sh server's opaque snapshotHash (matches nothing
   * locally). Usable as an opaque change token; NEVER as proof of modification.
   */
  computedHash?: string;
  subagents?: string[];
  [key: string]: unknown;
}

/** Global lock: `~/.agents/.skill-lock.json`, schema version 3. */
export interface GlobalLockEntry {
  source?: string;
  sourceType?: string;
  sourceUrl?: string;
  ref?: string;
  skillPath?: string;
  /** GitHub tree SHA of the upstream folder at install — opaque token only. */
  skillFolderHash?: string;
  installedAt?: string;
  updatedAt?: string;
  pluginName?: string;
  [key: string]: unknown;
}

export type LockRead<E> =
  | { status: 'ok'; path: string; entries: Record<string, E> }
  | { status: 'missing'; path: string }
  | { status: 'unparseable'; path: string; error: string }
  | { status: 'unsupported-version'; path: string; version: unknown };

export const PROJECT_LOCK_FILENAME = 'skills-lock.json';

export async function readProjectLock(projectDir: string): Promise<LockRead<ProjectLockEntry>> {
  return readLock(join(projectDir, PROJECT_LOCK_FILENAME), 1);
}

export async function readGlobalLock(lockPath: string): Promise<LockRead<GlobalLockEntry>> {
  return readLock(lockPath, 3);
}

async function readLock<E>(path: string, supportedVersion: number): Promise<LockRead<E>> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch {
    return { status: 'missing', path };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { status: 'unparseable', path, error: (e as Error).message };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { status: 'unparseable', path, error: 'lockfile is not a JSON object' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj['version'] !== supportedVersion) {
    return { status: 'unsupported-version', path, version: obj['version'] };
  }
  const skills = obj['skills'];
  if (skills === null || typeof skills !== 'object' || Array.isArray(skills)) {
    return { status: 'unparseable', path, error: '"skills" is not an object' };
  }
  const entries: Record<string, E> = {};
  for (const [name, entry] of Object.entries(skills as Record<string, unknown>)) {
    if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
      entries[name] = entry as E;
    }
  }
  return { status: 'ok', path, entries };
}

/** The opaque change token for reconciliation (§3.2 rule 2) — never reconstructed. */
export function lockToken(entry: ProjectLockEntry | GlobalLockEntry): string | null {
  const t = (entry as ProjectLockEntry).computedHash ?? (entry as GlobalLockEntry).skillFolderHash;
  return typeof t === 'string' && t.length > 0 ? t : null;
}

/**
 * Remove entries from the project lock — the ONLY write this app ever makes
 * to a CLI-owned file (D17 amendment, 2026-07-16): the CLI's own `remove`
 * verifiably leaves stale entries behind (.plans/02), so after a
 * disk-verified removal we delete exactly those keys, preserving the CLI's
 * format (version 1, alphabetically sorted skills). Unknown versions are
 * never touched.
 */
export async function removeProjectLockEntries(
  projectDir: string,
  skills: string[],
): Promise<{
  status: 'cleaned' | 'missing' | 'unsupported-version' | 'unparseable';
  removed: string[];
}> {
  const read = await readProjectLock(projectDir);
  if (read.status !== 'ok') return { status: read.status, removed: [] };
  const removed = skills.filter((s) => Object.hasOwn(read.entries, s));
  if (removed.length === 0) return { status: 'cleaned', removed };
  const remaining: Record<string, ProjectLockEntry> = {};
  for (const key of Object.keys(read.entries).sort((a, b) => a.localeCompare(b))) {
    if (!removed.includes(key)) remaining[key] = read.entries[key]!;
  }
  const tmp = `${read.path}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, JSON.stringify({ version: 1, skills: remaining }, null, 2) + '\n');
  await rename(tmp, read.path);
  return { status: 'cleaned', removed };
}
