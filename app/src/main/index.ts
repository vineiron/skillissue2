// Electron main process — hardened baseline per D21 and the Electron security
// checklist: sandboxed, context-isolated renderer; no raw Node in web content;
// navigation and window.open denied; IPC surface is an explicit allowlist.
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { CORE_VERSION } from '@skillissue2/core';

const isDev = !!process.env['ELECTRON_RENDERER_URL'];

// Single source of truth for handled IPC channels (preload mirrors this list).
const IPC = {
  ping: 'app:ping',
} as const;

function registerIpc(): void {
  ipcMain.handle(IPC.ping, () => ({
    app: app.getVersion(),
    core: CORE_VERSION,
    electron: process.versions.electron,
  }));
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1080,
    height: 720,
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  // Never navigate away or open child windows from renderer content.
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

  void app.whenReady().then(() => {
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
