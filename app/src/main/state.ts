// Main-process state service: thin shell around core's collectSnapshot.
// Owns the registry, maps core snapshots to IPC DTOs, and enforces the
// WSL/UNC v1 stance at registration time (§3.3/§5).
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import {
  collectSnapshot,
  diffSkillAgainstUpstream,
  loadPresets,
  removeProjectLockEntries,
  scanProject,
  loadRegistry,
  planPresetApply,
  savePresets,
  saveRegistry,
  type AppSnapshot,
  type GlobalScan,
  type Preset,
  type PresetPlan,
  type ProjectScan,
  type ProjectsRegistry,
  type ScannedSkill,
} from '@skillissue2/core';
import type { FindingDto, ProjectDto, SkillDto, SnapshotDto } from '../shared/ipc.js';

export class StateService {
  private registry: ProjectsRegistry = { version: 1, projects: [] };
  private presets: Preset[] = [];
  private lastSnapshot: SnapshotDto | null = null;
  private lastCore: AppSnapshot | null = null;

  constructor(private readonly sidecarDir: string) {}

  private get registryFile(): string {
    return join(this.sidecarDir, 'projects.json');
  }

  private get presetsFile(): string {
    return join(this.sidecarDir, 'presets.json');
  }

  async init(): Promise<void> {
    this.registry = await loadRegistry(this.registryFile);
    this.presets = (await loadPresets(this.presetsFile)).presets;
  }

  listPresets(): Preset[] {
    return this.presets;
  }

  async upsertPreset(preset: Preset): Promise<void> {
    this.presets = [...this.presets.filter((p) => p.name !== preset.name), preset].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    await savePresets(this.presetsFile, { version: 1, presets: this.presets });
  }

  async deletePreset(name: string): Promise<void> {
    this.presets = this.presets.filter((p) => p.name !== name);
    await savePresets(this.presetsFile, { version: 1, presets: this.presets });
  }

  /** Plan a preset apply against the freshest scan of the target project. */
  async planPreset(
    name: string,
    projectRoot: string,
    mode: 'merge' | 'sync',
  ): Promise<PresetPlan | null> {
    const preset = this.presets.find((p) => p.name === name);
    if (!preset) return null;
    if (!this.lastCore) await this.refresh();
    const scan = this.lastCore?.projects.find((p) => p.root === projectRoot);
    if (!scan) return null;
    return planPresetApply(preset, mode, scan);
  }

  getCached(): SnapshotDto | null {
    return this.lastSnapshot;
  }

  async refresh(): Promise<SnapshotDto> {
    const stalenessToken = process.env['GITHUB_TOKEN'] ?? process.env['GH_TOKEN'];
    const snapshot = await collectSnapshot({
      projectDirs: this.registry.projects.map((p) => p.path),
      home: homedir(),
      sidecarDir: this.sidecarDir,
      staleness: {
        enabled: true,
        ...(stalenessToken ? { token: stalenessToken } : {}),
      },
    });
    this.lastCore = snapshot;
    this.lastSnapshot = toDto(snapshot);
    return this.lastSnapshot;
  }

  /** Returns an error string, or null on success. */
  async addProject(dir: string): Promise<string | null> {
    const path = resolve(dir);
    if (/^\\\\/.test(path)) {
      return 'WSL/UNC-hosted projects aren’t supported yet (planned) — pick a folder on a local drive.';
    }
    if (this.registry.projects.some((p) => p.path === path)) {
      return 'This folder is already registered.';
    }
    this.registry.projects.push({ path, addedAt: new Date().toISOString() });
    await saveRegistry(this.registryFile, this.registry);
    return null;
  }

  async removeProject(root: string): Promise<boolean> {
    const before = this.registry.projects.length;
    this.registry.projects = this.registry.projects.filter((p) => p.path !== root);
    if (this.registry.projects.length === before) return false;
    await saveRegistry(this.registryFile, this.registry);
    return true;
  }

  isRegistered(root: string): boolean {
    return this.registry.projects.some((p) => p.path === root);
  }

  /** Diff a GitHub-sourced skill against upstream (read-only, §4.3). */
  async diffSkill(scopeRoot: string, skillId: string) {
    if (!this.lastCore) await this.refresh();
    const skills =
      scopeRoot === 'global'
        ? (this.lastCore?.global.skills ?? [])
        : (this.lastCore?.projects.find((p) => p.root === scopeRoot)?.skills ?? []);
    const skill = skills.find((s) => (s.alias ?? s.name) === skillId);
    const entry = skill?.provenance?.entry;
    if (
      !skill ||
      !entry ||
      entry['sourceType'] !== 'github' ||
      typeof entry['source'] !== 'string' ||
      typeof entry['skillPath'] !== 'string'
    ) {
      return null;
    }
    const token = process.env['GITHUB_TOKEN'] ?? process.env['GH_TOKEN'];
    const diff = await diffSkillAgainstUpstream(
      skill.canonicalPath,
      {
        repo: entry['source'],
        ...(typeof entry['ref'] === 'string' && entry['ref'] ? { ref: entry['ref'] } : {}),
        skillPath: entry['skillPath'],
      },
      token ? { token } : {},
    );
    return { skill: skillId, source: entry['source'], ...diff };
  }

  /** Re-verify orphans on disk, then clean exactly those lock entries. */
  async cleanLockOrphans(root: string): Promise<string[]> {
    const scan = await scanProject(root);
    if (scan.orphanedLockEntries.length === 0) return [];
    const r = await removeProjectLockEntries(root, scan.orphanedLockEntries);
    return r.removed;
  }

  /** Reveal/reads are limited to registered roots and the user's home dir. */
  isPathVisible(path: string): boolean {
    const p = resolve(path);
    return p.startsWith(homedir()) || this.registry.projects.some((r) => p.startsWith(r.path));
  }
}

function toDto(snap: AppSnapshot): SnapshotDto {
  const findings: FindingDto[] = snap.findings.map((f) => ({
    type: f.type,
    severity: f.severity,
    ...(f.project !== undefined ? { project: f.project } : {}),
    skill: f.skill,
    ...(f.agent !== undefined ? { agent: f.agent } : {}),
    evidence: f.evidence,
    ...(f.suggestedAction !== undefined ? { suggestedAction: f.suggestedAction } : {}),
  }));

  const countsFor = (match: (f: FindingDto) => boolean) => {
    const counts = { error: 0, warning: 0, info: 0 };
    for (const f of findings) if (match(f)) counts[f.severity]++;
    return counts;
  };

  return {
    generatedAt: snap.generatedAt,
    stalenessRan: snap.stalenessRan,
    projects: snap.projects.map((p) =>
      projectToDto(
        p,
        countsFor((f) => f.project === p.root),
      ),
    ),
    global: {
      skills: snap.global.skills.map(skillToDto),
      counts: countsFor((f) => f.project === undefined),
    },
    findings,
  };
}

function projectToDto(p: ProjectScan, counts: ProjectDto['counts']): ProjectDto {
  return {
    root: p.root,
    name: basename(p.root),
    repoRoot: p.repoRoot,
    repoRootHint: p.repoRoot !== null && p.repoRoot !== p.root,
    skills: p.skills.map(skillToDto),
    counts,
  };
}

function skillToDto(s: ScannedSkill): SkillDto {
  const entry = s.provenance?.entry;
  return {
    id: s.alias ?? s.name,
    name: s.name,
    ...(s.alias !== undefined ? { alias: s.alias } : {}),
    scope: s.scope,
    canonicalPath: s.canonicalPath,
    placements: s.placements.map((pl) => ({ agent: pl.agent, kind: pl.kind, path: pl.path })),
    ...(typeof entry?.['source'] === 'string' ? { source: entry['source'] as string } : {}),
    ...(typeof entry?.['sourceType'] === 'string'
      ? { sourceType: entry['sourceType'] as string }
      : {}),
  };
}

// Type-only re-export so main/index.ts can stay import-light.
export type { GlobalScan };
