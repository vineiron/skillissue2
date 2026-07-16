// Preload — the only bridge between renderer and main. Exposes a minimal,
// explicit function surface via contextBridge; never raw ipcRenderer.
import { contextBridge, ipcRenderer } from 'electron';
import type { AddProjectResult, SnapshotDto, VersionInfo } from '../shared/ipc.js';

const api = {
  ping: (): Promise<VersionInfo> => ipcRenderer.invoke('app:ping'),
  getState: (): Promise<SnapshotDto> => ipcRenderer.invoke('state:get'),
  refresh: (): Promise<SnapshotDto> => ipcRenderer.invoke('state:refresh'),
  addProject: (): Promise<AddProjectResult> => ipcRenderer.invoke('projects:add'),
  removeProject: (root: string): Promise<SnapshotDto | null> =>
    ipcRenderer.invoke('projects:remove', root),
};

export type Skillissue2Api = typeof api;

contextBridge.exposeInMainWorld('skillissue2', api);
