// Upstream diff (§4.3 review-then-update): fetch a GitHub-sourced skill's
// upstream files and diff them against the local folder. Read-only; file
// contents come from raw.githubusercontent.com (CDN — not API-rate-limited);
// only the tree listing costs an API call.
import { readdir, readFile } from 'node:fs/promises';
import { join, posix, relative, sep } from 'node:path';

export type FileDiffStatus = 'only-upstream' | 'only-local' | 'modified' | 'unchanged' | 'skipped';

export interface FileDiff {
  path: string;
  status: FileDiffStatus;
  /** Unified-style diff lines (prefix '+', '-', ' ') for modified text files. */
  lines?: string[];
  note?: string;
}

export interface SkillDiff {
  files: FileDiff[];
  /** Set when upstream could not be fetched at all. */
  unavailable?: string;
}

const MAX_FILES = 60;
const MAX_BYTES = 150_000;

export interface DiffSource {
  /** "owner/repo" */
  repo: string;
  ref?: string;
  /** e.g. "skills/deploy-to-vercel/SKILL.md" — the lock's skillPath. */
  skillPath: string;
}

export async function diffSkillAgainstUpstream(
  localDir: string,
  source: DiffSource,
  opts: { token?: string; fetchImpl?: typeof fetch } = {},
): Promise<SkillDiff> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const dir = posix.dirname(source.skillPath.split('\\').join('/'));

  const upstream = await fetchUpstreamFiles(
    source.repo,
    source.ref ?? 'main',
    dir,
    fetchImpl,
    opts.token,
  );
  if (upstream.unavailable !== undefined) return { files: [], unavailable: upstream.unavailable };

  const local = await readLocalFiles(localDir);
  const paths = [...new Set([...Object.keys(upstream.files), ...Object.keys(local)])].sort((a, b) =>
    a.localeCompare(b),
  );

  const files: FileDiff[] = [];
  for (const path of paths.slice(0, MAX_FILES)) {
    const up = upstream.files[path];
    const loc = local[path];
    if (up === undefined) {
      files.push({ path, status: 'only-local', note: 'update would remove or ignore this file' });
    } else if (loc === undefined) {
      files.push({ path, status: 'only-upstream', note: 'update would add this file' });
    } else if (up === null || loc === null) {
      files.push({ path, status: 'skipped', note: 'binary or too large to diff' });
    } else if (up === loc) {
      files.push({ path, status: 'unchanged' });
    } else {
      files.push({ path, status: 'modified', lines: unifiedLines(loc, up) });
    }
  }
  if (paths.length > MAX_FILES) {
    files.push({
      path: `(+${paths.length - MAX_FILES} more files)`,
      status: 'skipped',
      note: 'diff capped',
    });
  }
  return { files };
}

/** null value = binary/too large. */
async function readLocalFiles(dir: string): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  const walk = async (current: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = join(current, e.name);
      if (e.isDirectory()) {
        if (e.name === '.git' || e.name === 'node_modules') continue;
        await walk(full);
      } else if (e.isFile()) {
        const rel = relative(dir, full).split(sep).join('/');
        const buf = await readFile(full).catch(() => null);
        out[rel] = buf === null ? null : decodeText(buf);
      }
    }
  };
  await walk(dir);
  return out;
}

async function fetchUpstreamFiles(
  repo: string,
  ref: string,
  dir: string,
  fetchImpl: typeof fetch,
  token?: string,
): Promise<{ files: Record<string, string | null>; unavailable?: string }> {
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': 'skillissue2',
  };
  if (token) headers['authorization'] = `Bearer ${token}`;

  const refCandidates = ref === 'main' ? ['main', 'master'] : [ref];
  for (const candidate of refCandidates) {
    let res: Response;
    try {
      res = await fetchImpl(
        `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(candidate)}?recursive=1`,
        { headers },
      );
    } catch (e) {
      return { files: {}, unavailable: `network error: ${(e as Error).message}` };
    }
    if (res.status === 404) continue;
    if (res.status === 403 || res.status === 429) {
      const resetEpoch = Number(res.headers.get('x-ratelimit-reset'));
      const when =
        Number.isFinite(resetEpoch) && resetEpoch > 0
          ? `resets ${new Date(resetEpoch * 1000).toLocaleTimeString()}`
          : 'try again later';
      return {
        files: {},
        unavailable: `GitHub API rate limit — ${when}, or set GITHUB_TOKEN (5,000 req/h, no scopes needed)`,
      };
    }
    if (!res.ok) return { files: {}, unavailable: `GitHub API error HTTP ${res.status}` };

    const body = (await res.json()) as {
      tree?: Array<{ path: string; type: string; size?: number }>;
    };
    const blobs = (body.tree ?? []).filter(
      (t) => t.type === 'blob' && (t.path === dir || t.path.startsWith(`${dir}/`)),
    );
    const files: Record<string, string | null> = {};
    for (const blob of blobs.slice(0, MAX_FILES)) {
      const rel = posix.relative(dir, blob.path);
      if ((blob.size ?? 0) > MAX_BYTES) {
        files[rel] = null;
        continue;
      }
      try {
        const raw = await fetchImpl(
          `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(candidate)}/${blob.path}`,
          { headers: { 'user-agent': 'skillissue2' } },
        );
        files[rel] = raw.ok ? decodeText(Buffer.from(await raw.arrayBuffer())) : null;
      } catch {
        files[rel] = null;
      }
    }
    return { files };
  }
  return { files: {}, unavailable: `ref(s) ${refCandidates.join('/')} not found upstream` };
}

function decodeText(buf: Buffer): string | null {
  if (buf.length > MAX_BYTES) return null;
  if (buf.includes(0)) return null; // crude binary check
  return buf.toString('utf8');
}

/**
 * Minimal LCS line diff → unified-style lines ('-' local, '+' upstream,
 * ' ' shared). "Local vs upstream": '+' lines are what an update would bring.
 */
export function unifiedLines(local: string, upstream: string): string[] {
  const a = local.split('\n');
  const b = upstream.split('\n');
  // DP LCS table (fine at skill-file scale; inputs capped at 150KB).
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push(` ${a[i]}`);
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      out.push(`-${a[i]}`);
      i++;
    } else {
      out.push(`+${b[j]}`);
      j++;
    }
  }
  while (i < m) out.push(`-${a[i++]}`);
  while (j < n) out.push(`+${b[j++]}`);
  return out;
}
