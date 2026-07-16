// Preload — the only bridge between renderer and main. Exposes a minimal,
// explicit function surface via contextBridge; never raw ipcRenderer.
import { contextBridge, ipcRenderer } from 'electron';
import type {
  AddProjectResult,
  AddSkillRequest,
  ApplyPresetResponse,
  EnvReport,
  MutationReportDto,
  PresetDto,
  ProjectPlanDto,
  RemoveSkillRequest,
  SkillDiffDto,
  SnapshotDto,
  UpdateSkillsRequest,
  VersionInfo,
} from '../shared/ipc.js';

export interface MutationResponse {
  report: MutationReportDto;
  snapshot: SnapshotDto;
}

const api = {
  ping: (): Promise<VersionInfo> => ipcRenderer.invoke('app:ping'),
  getState: (): Promise<SnapshotDto> => ipcRenderer.invoke('state:get'),
  refresh: (): Promise<SnapshotDto> => ipcRenderer.invoke('state:refresh'),
  addProject: (): Promise<AddProjectResult> => ipcRenderer.invoke('projects:add'),
  removeProject: (root: string): Promise<SnapshotDto | null> =>
    ipcRenderer.invoke('projects:remove', root),
  getEnv: (): Promise<EnvReport> => ipcRenderer.invoke('env:get'),
  updateCheck: (): Promise<{ latest: string; current: string; url: string } | null> =>
    ipcRenderer.invoke('app:update-check'),
  addSkill: (req: AddSkillRequest): Promise<MutationResponse | null> =>
    ipcRenderer.invoke('skills:add', req),
  removeSkill: (req: RemoveSkillRequest): Promise<MutationResponse | null> =>
    ipcRenderer.invoke('skills:remove', req),
  updateSkills: (req: UpdateSkillsRequest): Promise<MutationResponse | null> =>
    ipcRenderer.invoke('skills:update', req),
  reveal: (path: string): Promise<void> => ipcRenderer.invoke('skills:reveal', path),
  diffSkill: (req: { scopeRoot: string; skillId: string }): Promise<SkillDiffDto | null> =>
    ipcRenderer.invoke('skills:diff', req),
  cleanLockOrphans: (root: string): Promise<{ removed: string[]; snapshot: SnapshotDto } | null> =>
    ipcRenderer.invoke('locks:clean', root),
  listPresets: (): Promise<PresetDto[]> => ipcRenderer.invoke('presets:list'),
  savePreset: (preset: PresetDto): Promise<PresetDto[] | null> =>
    ipcRenderer.invoke('presets:save', preset),
  deletePreset: (name: string): Promise<PresetDto[] | null> =>
    ipcRenderer.invoke('presets:delete', name),
  planPreset: (req: {
    preset: string;
    projectRoots: string[];
    mode: 'merge' | 'sync';
  }): Promise<ProjectPlanDto[] | null> => ipcRenderer.invoke('presets:plan', req),
  applyPreset: (req: {
    preset: string;
    projectRoots: string[];
    mode: 'merge' | 'sync';
  }): Promise<ApplyPresetResponse | null> => ipcRenderer.invoke('presets:apply', req),
};

export type Skillissue2Api = typeof api;

contextBridge.exposeInMainWorld('skillissue2', api);
