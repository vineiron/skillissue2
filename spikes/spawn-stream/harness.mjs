// Spike #1 (plan.md Phase 0.1): spawn + line-stream the `skills` CLI the way the
// Electron main process will (child_process semantics are identical there).
//
// Two invocation strategies under test:
//   A) `npx -y skills@<pin>` — needs shell:true on Windows (.cmd shim + Node's
//      CVE-2024-27980 mitigation). Shell quoting makes dynamic args risky.
//   B) one-time `npm install --prefix <dir> skills@<pin>`, then spawn
//      `node <prefix>/node_modules/skills/bin/cli.mjs` — no shim, no shell,
//      argv-array safe for arbitrary skill names/URLs, and faster per call.
import { spawn, spawnSync } from 'node:child_process';

export const CLI_PIN = 'skills@1.5.18';

/**
 * Spawn a process and stream stdout/stderr as assembled lines.
 * Handles \n, \r\n and lone \r (spinner rewrites); flushes a trailing
 * partial line on close so no output is ever withheld.
 */
export function spawnStreaming(file, args, opts = {}) {
  const { cwd, env, timeoutMs = 120_000, shell = false, onLine } = opts;
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd,
      shell,
      env: { ...process.env, DISABLE_TELEMETRY: '1', DO_NOT_TRACK: '1', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const lines = [];
    const emit = (stream, line) => {
      lines.push({ stream, line });
      onLine?.(stream, line);
    };
    const assembler = (stream) => {
      let buf = '';
      return {
        push(chunk) {
          buf += chunk;
          let m;
          while ((m = buf.match(/\r\n|\n|\r/))) {
            emit(stream, buf.slice(0, m.index));
            buf = buf.slice(m.index + m[0].length);
          }
        },
        flush() {
          if (buf) (emit(stream, buf), (buf = ''));
        },
      };
    };
    const out = assembler('stdout');
    const err = assembler('stderr');
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (c) => out.push(c));
    child.stderr.on('data', (c) => err.push(c));

    let timedOut = false;
    const watchdog = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, timeoutMs);

    child.on('error', (e) => {
      clearTimeout(watchdog);
      reject(e);
    });
    child.on('close', (code, signal) => {
      clearTimeout(watchdog);
      out.flush();
      err.flush();
      resolve({ code, signal, timedOut, lines });
    });
  });
}

/** Kill a process tree. Plain child.kill() strands grandchildren on Windows. */
export function killTree(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { windowsHide: true });
  } else {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {}
    setTimeout(() => {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {}
    }, 2000).unref();
  }
}

/** Strategy A: run the pinned CLI via npx. Windows requires a shell. */
export function runViaNpx(cliArgs, opts = {}) {
  const win = process.platform === 'win32';
  return spawnStreaming('npx', ['-y', CLI_PIN, ...cliArgs], { ...opts, shell: win });
}

/** Strategy B setup: install the pinned CLI once into an app-managed prefix. */
export async function installCliPrefix(prefixDir) {
  const win = process.platform === 'win32';
  const res = await spawnStreaming(
    'npm',
    ['install', '--prefix', prefixDir, '--no-audit', '--no-fund', CLI_PIN],
    { shell: win, timeoutMs: 300_000 },
  );
  if (res.code !== 0) throw new Error(`npm install --prefix failed (exit ${res.code})`);
  return `${prefixDir}/node_modules/skills/bin/cli.mjs`;
}

/** Strategy B: run the installed CLI entry directly — no shell, argv-array safe. */
export function runViaEntry(entryPath, cliArgs, opts = {}) {
  return spawnStreaming(process.execPath, [entryPath, ...cliArgs], { ...opts, shell: false });
}

const ANSI = /\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07]*\x07/g;
export const stripAnsi = (s) => s.replace(ANSI, '');
