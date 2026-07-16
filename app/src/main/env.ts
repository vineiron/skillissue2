// Runtime prerequisite probe (§3.3): the app needs the USER'S Node ≥18 and
// npm — inside packaged Electron, process.execPath is Electron itself and the
// runAsNode fuse is deliberately disabled (D21). GUI apps launched from
// Finder/Dock don't inherit shell PATH on macOS, so probe via a login shell.
import { spawnStreaming, stripAnsi } from '@skillissue2/core';
import type { EnvReport } from '../shared/ipc.js';

let cached: EnvReport | null = null;

export async function probeEnvironment(force = false): Promise<EnvReport> {
  if (cached && !force) return cached;
  cached = await probe();
  return cached;
}

async function probe(): Promise<EnvReport> {
  const found = process.platform === 'win32' ? await probeWindows() : await probePosix();
  if (!found.nodePath) {
    return {
      ok: false,
      nodePath: null,
      npmPath: null,
      nodeVersion: null,
      detail:
        'Node.js was not found on your PATH. Install Node ≥20 (e.g. from nodejs.org or via your version manager), then retry.',
    };
  }
  const versionRes = await spawnStreaming(found.nodePath, ['-v'], { timeoutMs: 10_000 });
  const version = stripAnsi(versionRes.lines.find((l) => l.stream === 'stdout')?.line ?? '').trim();
  const major = Number(version.replace(/^v/, '').split('.')[0]);
  if (!Number.isFinite(major) || major < 18) {
    return {
      ok: false,
      nodePath: found.nodePath,
      npmPath: found.npmPath,
      nodeVersion: version || null,
      detail: `Node ${version || '(unknown version)'} found, but the skills CLI needs Node ≥18.`,
    };
  }
  if (!found.npmPath) {
    return {
      ok: false,
      nodePath: found.nodePath,
      npmPath: null,
      nodeVersion: version,
      detail: 'npm was not found on your PATH (needed once, to install the pinned skills CLI).',
    };
  }
  return {
    ok: true,
    nodePath: found.nodePath,
    npmPath: found.npmPath,
    nodeVersion: version,
    detail: `Node ${version}`,
  };
}

async function probePosix(): Promise<{ nodePath: string | null; npmPath: string | null }> {
  const shell = process.env['SHELL'] ?? '/bin/sh';
  // Try interactive-login first (nvm and friends often init in rc files),
  // then plain login as fallback.
  for (const flags of ['-ilc', '-lc']) {
    const res = await spawnStreaming(shell, [flags, 'command -v node; command -v npm'], {
      timeoutMs: 10_000,
    }).catch(() => null);
    if (!res) continue;
    const paths = res.lines
      .filter((l) => l.stream === 'stdout')
      .map((l) => stripAnsi(l.line).trim())
      .filter((l) => l.startsWith('/'));
    const nodePath = paths.find((p) => /\/node$/.test(p)) ?? null;
    const npmPath = paths.find((p) => /\/npm$/.test(p)) ?? null;
    if (nodePath) return { nodePath, npmPath };
  }
  return { nodePath: null, npmPath: null };
}

async function probeWindows(): Promise<{ nodePath: string | null; npmPath: string | null }> {
  const firstHit = async (cmd: string) => {
    const res = await spawnStreaming('where', [cmd], { timeoutMs: 10_000 }).catch(() => null);
    return (
      res?.lines.find((l) => l.stream === 'stdout' && l.line.trim().length > 0)?.line.trim() ?? null
    );
  };
  return { nodePath: await firstHit('node'), npmPath: await firstHit('npm.cmd') };
}
