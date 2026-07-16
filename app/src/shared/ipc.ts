// IPC data-transfer types shared by main/preload/renderer. Pure types, zero
// imports — the renderer's web tsconfig must never pull core's node-flavored
// module graph. Main maps core snapshots into these shapes.

export interface SkillDto {
  /** Stable identity within a scope: alias ?? name. */
  id: string;
  name: string;
  alias?: string;
  scope: 'project' | 'global';
  canonicalPath: string;
  placements: Array<{ agent: string; kind: 'direct' | 'symlink' | 'copy' }>;
  source?: string;
  sourceType?: string;
}

export interface FindingDto {
  type: string;
  severity: 'error' | 'warning' | 'info';
  project?: string;
  skill: string;
  agent?: string;
  evidence: string;
  suggestedAction?: string;
}

export interface SeverityCounts {
  error: number;
  warning: number;
  info: number;
}

export interface ProjectDto {
  root: string;
  /** Display name (basename of root). */
  name: string;
  repoRoot: string | null;
  /** True when the registered dir sits inside a larger repo. */
  repoRootHint: boolean;
  skills: SkillDto[];
  counts: SeverityCounts;
}

export interface SnapshotDto {
  generatedAt: string;
  stalenessRan: boolean;
  projects: ProjectDto[];
  global: { skills: SkillDto[]; counts: SeverityCounts };
  findings: FindingDto[];
}

export type AddProjectResult =
  | { ok: true; snapshot: SnapshotDto }
  | { ok: false; reason: string }
  | { ok: false; reason: 'cancelled' };

export interface VersionInfo {
  app: string;
  core: string;
  electron: string;
}
