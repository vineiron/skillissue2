// Preload — the only bridge between renderer and main. Exposes a minimal,
// explicit function surface via contextBridge; never raw ipcRenderer.
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  ping: (): Promise<{ app: string; core: string; electron: string }> =>
    ipcRenderer.invoke('app:ping'),
};

export type Skillissue2Api = typeof api;

contextBridge.exposeInMainWorld('skillissue2', api);
