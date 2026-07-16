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
  placements: Array<{ agent: string; kind: 'direct' | 'symlink' | 'copy'; path: string }>;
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

export interface EnvReport {
  ok: boolean;
  nodePath: string | null;
  npmPath: string | null;
  nodeVersion: string | null;
  detail: string;
}

export interface MutationReportDto {
  op: 'add' | 'remove' | 'update';
  /** Exit code was zero. NOT the same as verified — exit codes lie. */
  ok: boolean;
  /** Disk state matched the expected outcome. */
  verified: boolean;
  notes: string[];
  outputTail: string[];
}

export interface AddSkillRequest {
  projectRoot: string;
  source: string;
  skills: string[];
  agents: string[];
}

export interface RemoveSkillRequest {
  projectRoot: string;
  skill: string;
  agents: string[] | 'all';
  expectGonePaths: string[];
  /** Canonical paths of the project's OTHER skills — over-removal tripwire. */
  expectSurvivePaths: string[];
}

export interface UpdateSkillsRequest {
  projectRoot: string;
  skills: string[];
}

export interface PresetItemDto {
  source: string;
  skill: string;
  agents: string[];
  ref?: string;
}

export interface PresetDto {
  name: string;
  description?: string;
  items: PresetItemDto[];
}

export interface PresetPlanDto {
  preset: string;
  mode: 'merge' | 'sync';
  projectRoot: string;
  managedAgents: string[];
  adds: Array<{ skill: string; source: string; agents: string[] }>;
  removals: Array<{ skill: string; agent: string; placementPath: string }>;
  untouched: Array<{ skill: string; reason: string }>;
  warnings: string[];
}

export interface ApplyItemDto {
  label: string;
  ok: boolean;
  verified: boolean;
  notes: string[];
}

export interface ProjectPlanDto {
  projectRoot: string;
  plan: PresetPlanDto;
}

export interface ApplyPresetResponse {
  results: Array<{ projectRoot: string; plan: PresetPlanDto; items: ApplyItemDto[] }>;
  snapshot: SnapshotDto;
}

export interface FileDiffDto {
  path: string;
  status: 'only-upstream' | 'only-local' | 'modified' | 'unchanged' | 'skipped';
  lines?: string[];
  note?: string;
}

export interface SkillDiffDto {
  skill: string;
  source: string;
  files: FileDiffDto[];
  unavailable?: string;
}
