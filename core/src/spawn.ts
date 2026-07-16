// Typed port of the spike-verified spawn/stream harness (.plans/02):
// line-oriented streaming that handles \n, \r\n, and lone \r (spinners),
// flushes trailing partial lines on close, and tree-kills on timeout.
import { spawn, spawnSync } from 'node:child_process';

export interface StreamLine {
  stream: 'stdout' | 'stderr';
  line: string;
}

export interface SpawnResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
  lines: StreamLine[];
}

export interface SpawnOptions {
  cwd?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
  shell?: boolean;
  onLine?: (line: StreamLine) => void;
}

export function spawnStreaming(
  file: string,
  args: string[],
  opts: SpawnOptions = {},
): Promise<SpawnResult> {
  const { cwd, env, timeoutMs = 120_000, shell = false, onLine } = opts;
  return new Promise((resolvePromise, reject) => {
    const child = spawn(file, args, {
      cwd,
      shell,
      env: { ...process.env, DISABLE_TELEMETRY: '1', DO_NOT_TRACK: '1', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const lines: StreamLine[] = [];
    const emit = (stream: StreamLine['stream'], line: string) => {
      const entry = { stream, line };
      lines.push(entry);
      onLine?.(entry);
    };
    const assembler = (stream: StreamLine['stream']) => {
      let buf = '';
      return {
        push(chunk: string) {
          buf += chunk;
          let m: RegExpMatchArray | null;
          while ((m = buf.match(/\r\n|\n|\r/))) {
            emit(stream, buf.slice(0, m.index));
            buf = buf.slice(m.index! + m[0].length);
          }
        },
        flush() {
          if (buf) {
            emit(stream, buf);
            buf = '';
          }
        },
      };
    };
    const out = assembler('stdout');
    const err = assembler('stderr');
    child.stdout!.setEncoding('utf8');
    child.stderr!.setEncoding('utf8');
    child.stdout!.on('data', (c: string) => out.push(c));
    child.stderr!.on('data', (c: string) => err.push(c));

    let timedOut = false;
    const watchdog = setTimeout(() => {
      timedOut = true;
      if (child.pid !== undefined) killTree(child.pid);
    }, timeoutMs);

    child.on('error', (e) => {
      clearTimeout(watchdog);
      reject(e);
    });
    child.on('close', (code, signal) => {
      clearTimeout(watchdog);
      out.flush();
      err.flush();
      resolvePromise({ code, signal, timedOut, lines });
    });
  });
}

/** Kill a process tree — plain kill() strands grandchildren on Windows. */
export function killTree(pid: number): void {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { windowsHide: true });
  } else {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
    setTimeout(() => {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        /* already gone */
      }
    }, 2000).unref();
  }
}

// eslint-disable-next-line no-control-regex -- ANSI escapes are control chars by definition
const ANSI = /\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07]*\x07/g;
export const stripAnsi = (s: string): string => s.replace(ANSI, '');
