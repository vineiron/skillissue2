// Domain model per architecture.md §2. Engines land in Phase 2; the types
// anchor the boundaries now so app/ code cannot drift from the vocabulary.

export type Scope = 'project' | 'global';

/** How an agent sees a skill: reads canonical dir directly, via symlink, or a real copy. */
export type PlacementKind = 'direct' | 'symlink' | 'copy';

export type DoctorFindingType =
  | 'outdated'
  | 'staleness-unknown'
  | 'locally-modified'
  | 'diverged'
  | 'broken-frontmatter'
  | 'name-dir-mismatch'
  | 'missing-referenced-file'
  | 'duplicate-shadowed'
  | 'broken-link'
  | 'copy-drift'
  | 'baseline-unknown'
  | 'orphaned-lock-entry'
  | 'unchecked-this-pass';

export type FindingSeverity = 'error' | 'warning' | 'info';

export interface DoctorFinding {
  type: DoctorFindingType;
  severity: FindingSeverity;
  /** Registered project path; absent for global-scope findings. */
  project?: string;
  skill: string;
  agent?: string;
  /** Human-readable, specific evidence — never a bare label. */
  evidence: string;
  suggestedAction?: string;
}

export interface Placement {
  agent: string;
  kind: PlacementKind;
  path: string;
}

export interface SkillInstallation {
  name: string;
  /** Directory-qualified alias for monorepo-nested skills, e.g. "apps/web:deploy". */
  alias?: string;
  scope: Scope;
  canonicalPath: string;
  placements: Placement[];
}

export const CORE_VERSION = '0.1.0';
