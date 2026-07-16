// Electron main process — hardened baseline per D21 and the Electron security
// checklist: sandboxed, context-isolated renderer; no raw Node in web content;
// navigation and window.open denied; IPC surface is an explicit allowlist
// with argument validation in every handler.
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { CORE_VERSION } from '@skillissue2/core';
import { probeEnvironment } from './env.js';
import { MutationService } from './mutations.js';
import { StateService } from './state.js';
import type {
  AddProjectResult,
  AddSkillRequest,
  ApplyItemDto,
  PresetDto,
  RemoveSkillRequest,
  UpdateSkillsRequest,
} from '../shared/ipc.js';

const isDev = !!process.env['ELECTRON_RENDERER_URL'];

// E2E harness (and power users) can relocate all app state.
if (process.env['SKILLISSUE2_USER_DATA']) {
  app.setPath('userData', process.env['SKILLISSUE2_USER_DATA']);
}

const state = new StateService(join(app.getPath('userData'), 'sidecar'));
const mutations = new MutationService(app.getPath('userData'));

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string');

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

  ipcMain.handle('env:get', () => probeEnvironment());

  // Release prompt (D16, unsigned-era fallback for auto-update): resolve the
  // latest tag via the releases/latest redirect — no API, no rate limit.
  ipcMain.handle('app:update-check', async () => {
    if (isDev) return null;
    try {
      const res = await fetch('https://github.com/vineiron/skillissue2/releases/latest', {
        redirect: 'manual',
      });
      const m = (res.headers.get('location') ?? '').match(/\/tag\/v?([\d.]+)$/);
      if (!m) return null;
      const latest = m[1]!;
      const current = app.getVersion();
      const newer =
        latest
          .split('.')
          .map(Number)
          .reduce((acc, x, i) => acc || Math.sign(x - (Number(current.split('.')[i]) || 0)), 0) > 0;
      return newer
        ? { latest, current, url: 'https://github.com/vineiron/skillissue2/releases/latest' }
        : null;
    } catch {
      return null;
    }
  });

  ipcMain.handle('skills:add', async (_event, req: unknown) => {
    const r = req as AddSkillRequest;
    if (
      !r ||
      typeof r.projectRoot !== 'string' ||
      !state.isRegistered(r.projectRoot) ||
      typeof r.source !== 'string' ||
      r.source.length === 0 ||
      /\s/.test(r.source) ||
      !isStringArray(r.skills) ||
      !isStringArray(r.agents)
    ) {
      return null;
    }
    const report = await mutations.add({
      projectDir: r.projectRoot,
      source: r.source,
      skills: r.skills,
      agents: r.agents,
    });
    return { report, snapshot: await state.refresh() };
  });

  ipcMain.handle('skills:remove', async (_event, req: unknown) => {
    const r = req as RemoveSkillRequest;
    if (
      !r ||
      typeof r.projectRoot !== 'string' ||
      !state.isRegistered(r.projectRoot) ||
      typeof r.skill !== 'string' ||
      !(r.agents === 'all' || isStringArray(r.agents)) ||
      !isStringArray(r.expectGonePaths) ||
      !r.expectGonePaths.every((p) => p.startsWith(r.projectRoot)) ||
      !isStringArray(r.expectSurvivePaths)
    ) {
      return null;
    }
    const report = await mutations.remove({
      projectDir: r.projectRoot,
      skills: [r.skill],
      agents: r.agents,
      expectGonePaths: r.expectGonePaths,
      expectSurvivePaths: r.expectSurvivePaths,
    });
    return { report, snapshot: await state.refresh() };
  });

  ipcMain.handle('skills:update', async (_event, req: unknown) => {
    const r = req as UpdateSkillsRequest;
    if (
      !r ||
      typeof r.projectRoot !== 'string' ||
      !state.isRegistered(r.projectRoot) ||
      !isStringArray(r.skills) ||
      r.skills.length === 0
    ) {
      return null;
    }
    const report = await mutations.update({ projectDir: r.projectRoot, skills: r.skills });
    return { report, snapshot: await state.refresh() };
  });

  const isValidPreset = (p: unknown): p is PresetDto => {
    const x = p as PresetDto;
    return (
      !!x &&
      typeof x.name === 'string' &&
      x.name.trim().length > 0 &&
      Array.isArray(x.items) &&
      x.items.every(
        (i) =>
          typeof i.source === 'string' &&
          i.source.length > 0 &&
          !/\s/.test(i.source) &&
          typeof i.skill === 'string' &&
          i.skill.length > 0 &&
          isStringArray(i.agents) &&
          i.agents.length > 0,
      )
    );
  };

  ipcMain.handle('presets:list', () => state.listPresets());

  ipcMain.handle('presets:save', async (_event, preset: unknown) => {
    if (!isValidPreset(preset)) return null;
    await state.upsertPreset(preset);
    return state.listPresets();
  });

  ipcMain.handle('presets:delete', async (_event, name: unknown) => {
    if (typeof name !== 'string') return null;
    await state.deletePreset(name);
    return state.listPresets();
  });

  const validPresetReq = (
    req: unknown,
  ): req is { preset: string; projectRoots: string[]; mode: 'merge' | 'sync' } => {
    const r = req as { preset: string; projectRoots: string[]; mode: 'merge' | 'sync' };
    return (
      !!r &&
      typeof r.preset === 'string' &&
      isStringArray(r.projectRoots) &&
      r.projectRoots.length > 0 &&
      r.projectRoots.every((root) => state.isRegistered(root)) &&
      (r.mode === 'merge' || r.mode === 'sync')
    );
  };

  ipcMain.handle('presets:plan', async (_event, req: unknown) => {
    if (!validPresetReq(req)) return null;
    const out = [];
    for (const projectRoot of req.projectRoots) {
      const plan = await state.planPreset(req.preset, projectRoot, req.mode);
      if (plan) out.push({ projectRoot, plan });
    }
    return out;
  });

  ipcMain.handle('presets:apply', async (_event, req: unknown) => {
    if (!validPresetReq(req)) return null;
    // Recompute every plan server-side at confirm time — never trust an
    // echoed plan payload, never act on a stale preview. Fleet applies run
    // project-by-project with per-item reporting (Dependabot lesson).
    const results = [];
    for (const projectRoot of req.projectRoots) {
      const plan = await state.planPreset(req.preset, projectRoot, req.mode);
      if (!plan) continue;
      const items: ApplyItemDto[] = [];
      for (const add of plan.adds) {
        const report = await mutations.add({
          projectDir: projectRoot,
          source: add.source,
          skills: [add.skill],
          agents: add.agents,
        });
        items.push({
          label: `add ${add.skill} (${add.agents.join(', ')})`,
          ok: report.ok,
          verified: report.verified,
          notes: report.notes,
        });
      }
      for (const rem of plan.removals) {
        const report = await mutations.remove({
          projectDir: projectRoot,
          skills: [rem.skill],
          agents: [rem.agent],
          expectGonePaths: [rem.placementPath],
        });
        items.push({
          label: `remove ${rem.skill} placement (${rem.agent})`,
          ok: report.ok,
          verified: report.verified,
          notes: report.notes,
        });
      }
      results.push({ projectRoot, plan, items });
    }
    return { results, snapshot: await state.refresh() };
  });

  ipcMain.handle('skills:diff', async (_event, req: unknown) => {
    const r = req as { scopeRoot: string; skillId: string };
    if (
      !r ||
      typeof r.scopeRoot !== 'string' ||
      typeof r.skillId !== 'string' ||
      (r.scopeRoot !== 'global' && !state.isRegistered(r.scopeRoot))
    ) {
      return null;
    }
    return state.diffSkill(r.scopeRoot, r.skillId);
  });

  ipcMain.handle('locks:clean', async (_event, root: unknown) => {
    if (typeof root !== 'string' || !state.isRegistered(root)) return null;
    const removed = await state.cleanLockOrphans(root);
    return { removed, snapshot: await state.refresh() };
  });

  ipcMain.handle('skills:reveal', (_event, path: unknown) => {
    if (typeof path !== 'string') return;
    // Only reveal paths inside a registered project or the user's home.
    if (!state.isPathVisible(path)) return;
    shell.showItemInFolder(path);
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
