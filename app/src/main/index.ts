// Electron main process — hardened baseline per D21 and the Electron security
// checklist: sandboxed, context-isolated renderer; no raw Node in web content;
// navigation and window.open denied; IPC surface is an explicit allowlist
// with argument validation in every handler.
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { CORE_VERSION } from '@skillissue2/core';
import { StateService } from './state.js';
import type { AddProjectResult } from '../shared/ipc.js';

const isDev = !!process.env['ELECTRON_RENDERER_URL'];

const state = new StateService(join(app.getPath('userData'), 'sidecar'));

function registerIpc(): void {
  ipcMain.handle('app:ping', () => ({
    app: app.getVersion(),
    core: CORE_VERSION,
    electron: process.versions.electron,
  }));

  ipcMain.handle('state:get', async () => state.getCached() ?? (await state.refresh()));

  ipcMain.handle('state:refresh', () => state.refresh());

  ipcMain.handle('projects:add', async (event): Promise<AddProjectResult> => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return { ok: false, reason: 'no window' };
    const picked = await dialog.showOpenDialog(win, {
      title: 'Register a project folder',
      properties: ['openDirectory'],
    });
    const dir = picked.filePaths[0];
    if (picked.canceled || !dir) return { ok: false, reason: 'cancelled' };
    const error = await state.addProject(dir);
    if (error) return { ok: false, reason: error };
    return { ok: true, snapshot: await state.refresh() };
  });

  ipcMain.handle('projects:remove', async (_event, root: unknown) => {
    if (typeof root !== 'string' || !state.isRegistered(root)) return null;
    await state.removeProject(root);
    return state.refresh();
  });
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1120,
    height: 760,
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault();
  });

  if (isDev) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL']!);
  } else {
    void win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  void app.whenReady().then(async () => {
    await state.init();
    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
