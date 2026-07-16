// Staleness engine (§3.2 outdated / §6 degraded mode): GitHub Trees API with
// ETag conditional requests; on rate limit, remaining skills degrade to
// visible `unchecked-this-pass` — never a stalled scan, never silence.
//
// Anchors: a GLOBAL lock's skillFolderHash is a true install-time tree SHA.
// PROJECT locks have no tree anchor (computedHash is a content/opaque hash),
// so the engine records a first-check WATERMARK tree SHA and detects changes
// from then on — honestly reported as staleness-unknown until the watermark
// exists. Watermark keys include the lock token, so any external update
// (token change) naturally starts a fresh watermark.
import { posix } from 'node:path';
import type { UpstreamStatus } from './doctor.js';
import type { GlobalLockEntry } from './lockfiles.js';
import type { ScannedSkill } from './scanner.js';

export interface StalenessCache {
  version: 1;
  /** ISO timestamp: skip all GitHub API calls until then (rate-limit cooldown). */
  apiCooldownUntil?: string;
  /** "<owner>/<repo>@<ref>" → last tree fetch. */
  repos: Record<
    string,
    { etag?: string; folderShas: Record<string, string>; fetchedAt: string; truncated?: boolean }
  >;
  /** "<skillKey>#<lockToken>" → first-seen upstream tree SHA. */
  watermarks: Record<string, string>;
}

export const emptyStalenessCache = (): StalenessCache => ({
  version: 1,
  repos: {},
  watermarks: {},
});

export interface StalenessItem {
  key: string;
  skill: ScannedSkill;
}

export interface StalenessOptions {
  cache: StalenessCache;
  /** GitHub token (optional — unauthenticated works with ETags, 60 req/h). */
  token?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

export interface StalenessResult {
  statuses: Record<string, UpstreamStatus>;
  cacheChanged: boolean;
}

interface RepoTarget {
  repo: string;
  ref: string;
  items: Array<{ key: string; skill: ScannedSkill; dir: string; anchor: string | null }>;
}

export async function checkUpstream(
  items: StalenessItem[],
  opts: StalenessOptions,
): Promise<StalenessResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = opts.now ?? (() => new Date());
  const statuses: Record<string, UpstreamStatus> = {};
  let cacheChanged = false;

  // Rate-limit cooldown: don't burn requests we know will be refused.
  const cooldown = opts.cache.apiCooldownUntil ? new Date(opts.cache.apiCooldownUntil) : null;
  const coolingDown = cooldown !== null && now() < cooldown;

  // Group checkable GitHub items by repo@ref; everything else gets no status
  // (the doctor emits staleness-unknown for those by default).
  const targets = new Map<string, RepoTarget>();
  for (const { key, skill } of items) {
    const prov = skill.provenance;
    const entry = prov?.entry;
    if (!prov || !entry || entry['sourceType'] !== 'github') continue;
    const repo = typeof entry['source'] === 'string' ? entry['source'] : null;
    const skillPath = typeof entry['skillPath'] === 'string' ? entry['skillPath'] : null;
    if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !skillPath) continue;
    const ref = typeof entry['ref'] === 'string' && entry['ref'] ? entry['ref'] : 'main';
    const dir = posix.dirname(skillPath.split('\\').join('/'));
    const anchor =
      prov.lock === 'global' && typeof (entry as GlobalLockEntry).skillFolderHash === 'string'
        ? ((entry as GlobalLockEntry).skillFolderHash as string)
        : null;
    const id = `${repo}@${ref}`;
    if (!targets.has(id)) targets.set(id, { repo, ref, items: [] });
    targets.get(id)!.items.push({ key, skill, dir, anchor });
  }

  for (const [id, target] of targets) {
    if (coolingDown) {
      for (const item of target.items) {
        statuses[item.key] = {
          status: 'unchecked-this-pass',
          detail: `GitHub API rate limited — checks resume after ${cooldown.toLocaleTimeString()} (or set GITHUB_TOKEN for 5,000 req/h)`,
        };
      }
      continue;
    }
    const fetched = await fetchRepoTree(id, target, opts.cache, fetchImpl, opts.token, now);
    cacheChanged ||= fetched.cacheChanged;

    if (fetched.kind === 'unavailable') {
      for (const item of target.items) {
        statuses[item.key] = { status: 'unchecked-this-pass', detail: fetched.detail };
      }
      continue;
    }

    const { folderShas, truncated } = fetched;
    for (const item of target.items) {
      if (truncated && folderShas[item.dir] === undefined) {
        statuses[item.key] = {
          status: 'unchecked-this-pass',
          detail: 'upstream tree listing was truncated by GitHub — folder SHA unavailable',
        };
        continue;
      }
      const currentSha = folderShas[item.dir];
      if (currentSha === undefined) {
        // Folder absent upstream: could be deleted or moved — unknown, not "current".
        statuses[item.key] = {
          status: 'unchecked-this-pass',
          detail: `folder "${item.dir}" not found in upstream tree`,
        };
        continue;
      }

      const anchor =
        item.anchor ??
        opts.cache.watermarks[watermarkKey(item.key, item.skill.provenance?.token ?? null)] ??
        null;
      if (anchor === null) {
        opts.cache.watermarks[watermarkKey(item.key, item.skill.provenance?.token ?? null)] =
          currentSha;
        cacheChanged = true;
        // First check: we cannot know if upstream moved between install and now.
        continue; // doctor reports staleness-unknown ("watermark recorded")
      }
      statuses[item.key] =
        anchor === currentSha
          ? { status: 'current' }
          : { status: 'outdated', detail: 'upstream folder changed since install/watermark' };
    }
  }

  return { statuses, cacheChanged };
}

const watermarkKey = (key: string, token: string | null) => `${key}#${token ?? 'no-token'}`;

type FetchOutcome =
  | { kind: 'ok'; folderShas: Record<string, string>; truncated: boolean; cacheChanged: boolean }
  | { kind: 'unavailable'; detail: string; cacheChanged: boolean };

async function fetchRepoTree(
  id: string,
  target: RepoTarget,
  cache: StalenessCache,
  fetchImpl: typeof fetch,
  token: string | undefined,
  now: () => Date,
): Promise<FetchOutcome> {
  const cached = cache.repos[id];
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': 'skillissue2',
  };
  if (token) headers['authorization'] = `Bearer ${token}`;
  if (cached?.etag) headers['if-none-match'] = cached.etag;

  const tryRefs = target.ref === 'main' ? ['main', 'master'] : [target.ref];
  for (const ref of tryRefs) {
    const url = `https://api.github.com/repos/${target.repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`;
    let res: Response;
    try {
      res = await fetchImpl(url, { headers });
    } catch (e) {
      return {
        kind: 'unavailable',
        detail: `network error contacting GitHub: ${(e as Error).message}`,
        cacheChanged: false,
      };
    }

    if (res.status === 304 && cached) {
      return {
        kind: 'ok',
        folderShas: cached.folderShas,
        truncated: cached.truncated ?? false,
        cacheChanged: false,
      };
    }
    if (res.status === 403 || res.status === 429) {
      const remaining = res.headers.get('x-ratelimit-remaining');
      const resetEpoch = Number(res.headers.get('x-ratelimit-reset'));
      let resetNote = 'reset time unknown';
      let cacheChanged = false;
      if (remaining === '0' && Number.isFinite(resetEpoch) && resetEpoch > 0) {
        const reset = new Date(resetEpoch * 1000);
        cache.apiCooldownUntil = reset.toISOString();
        cacheChanged = true;
        resetNote = `resets ${reset.toLocaleTimeString()}`;
      }
      return {
        kind: 'unavailable',
        detail:
          remaining === '0'
            ? `GitHub API rate limit exhausted (unauthenticated is 60/h, shared per IP) — ${resetNote}; set GITHUB_TOKEN for 5,000 req/h`
            : `GitHub API refused the request (HTTP ${res.status})`,
        cacheChanged,
      };
    }
    if (res.status === 404) continue; // try next ref candidate
    if (!res.ok) {
      return {
        kind: 'unavailable',
        detail: `GitHub API error HTTP ${res.status}`,
        cacheChanged: false,
      };
    }

    const body = (await res.json()) as {
      tree?: Array<{ path: string; type: string; sha: string }>;
      truncated?: boolean;
    };
    const folderShas: Record<string, string> = {};
    for (const t of body.tree ?? []) {
      if (t.type === 'tree') folderShas[t.path] = t.sha;
    }
    const etag = res.headers.get('etag');
    cache.repos[id] = {
      ...(etag ? { etag } : {}),
      folderShas,
      fetchedAt: now().toISOString(),
      truncated: body.truncated ?? false,
    };
    return { kind: 'ok', folderShas, truncated: body.truncated ?? false, cacheChanged: true };
  }
  return {
    kind: 'unavailable',
    detail: `ref(s) ${tryRefs.join('/')} not found upstream (repo moved, deleted, or private)`,
    cacheChanged: false,
  };
}
