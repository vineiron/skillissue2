import { describe, expect, it } from 'vitest';
import type { ScannedSkill } from './scanner.js';
import { checkUpstream, emptyStalenessCache } from './staleness.js';

function mkSkill(prov: {
  lock: 'project' | 'global';
  entry: Record<string, unknown>;
  token: string | null;
}): ScannedSkill {
  return {
    name: 'a',
    scope: prov.lock === 'global' ? 'global' : 'project',
    canonicalPath: '/x/a',
    containerRel: '',
    contentHash: 'disk',
    hasSkillMd: true,
    skillMd: null,
    nameDirMismatch: false,
    missingRefs: [],
    placements: [],
    copyHashes: {},
    provenance: prov,
  };
}

const treeResponse = (shas: Record<string, string>, opts: { etag?: string } = {}) =>
  new Response(
    JSON.stringify({
      truncated: false,
      tree: Object.entries(shas).map(([path, sha]) => ({ path, type: 'tree', sha })),
    }),
    { status: 200, headers: opts.etag ? { etag: opts.etag } : {} },
  );

describe('checkUpstream', () => {
  it('global-lock anchor: current vs outdated directly', async () => {
    const skill = mkSkill({
      lock: 'global',
      entry: {
        sourceType: 'github',
        source: 'o/r',
        skillPath: 'skills/a/SKILL.md',
        skillFolderHash: 'sha-installed',
      },
      token: 'sha-installed',
    });
    const cache = emptyStalenessCache();
    const fetchImpl = (async () =>
      treeResponse({ 'skills/a': 'sha-installed' })) as unknown as typeof fetch;
    const r1 = await checkUpstream([{ key: 'k', skill }], { cache, fetchImpl });
    expect(r1.statuses['k']).toEqual({ status: 'current' });

    const fetch2 = (async () => treeResponse({ 'skills/a': 'sha-NEW' })) as unknown as typeof fetch;
    const r2 = await checkUpstream([{ key: 'k', skill }], {
      cache: emptyStalenessCache(),
      fetchImpl: fetch2,
    });
    expect(r2.statuses['k']!.status).toBe('outdated');
  });

  it('project-lock watermark: first check records, second detects change', async () => {
    const skill = mkSkill({
      lock: 'project',
      entry: {
        sourceType: 'github',
        source: 'o/r',
        skillPath: 'skills/a/SKILL.md',
        computedHash: 'opaque',
      },
      token: 'opaque',
    });
    const cache = emptyStalenessCache();

    const first = await checkUpstream([{ key: 'k', skill }], {
      cache,
      fetchImpl: (async () => treeResponse({ 'skills/a': 'sha-1' })) as unknown as typeof fetch,
    });
    // First check: no status → doctor reports staleness-unknown; watermark recorded.
    expect(first.statuses['k']).toBeUndefined();
    expect(first.cacheChanged).toBe(true);

    const unchanged = await checkUpstream([{ key: 'k', skill }], {
      cache,
      fetchImpl: (async () => treeResponse({ 'skills/a': 'sha-1' })) as unknown as typeof fetch,
    });
    expect(unchanged.statuses['k']).toEqual({ status: 'current' });

    const moved = await checkUpstream([{ key: 'k', skill }], {
      cache,
      fetchImpl: (async () => treeResponse({ 'skills/a': 'sha-2' })) as unknown as typeof fetch,
    });
    expect(moved.statuses['k']!.status).toBe('outdated');
  });

  it('rate limit degrades to unchecked-this-pass with a specific detail', async () => {
    const skill = mkSkill({
      lock: 'project',
      entry: { sourceType: 'github', source: 'o/r', skillPath: 'skills/a/SKILL.md' },
      token: null,
    });
    const fetchImpl = (async () =>
      new Response('rate limited', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0' },
      })) as unknown as typeof fetch;
    const r = await checkUpstream([{ key: 'k', skill }], {
      cache: emptyStalenessCache(),
      fetchImpl,
    });
    expect(r.statuses['k']!.status).toBe('unchecked-this-pass');
    expect((r.statuses['k'] as { detail?: string }).detail).toMatch(/rate limit/);
  });

  it('304 serves from cache without counting as a change', async () => {
    const skill = mkSkill({
      lock: 'global',
      entry: {
        sourceType: 'github',
        source: 'o/r',
        skillPath: 'skills/a/SKILL.md',
        skillFolderHash: 'sha-1',
      },
      token: 'sha-1',
    });
    const cache = emptyStalenessCache();
    await checkUpstream([{ key: 'k', skill }], {
      cache,
      fetchImpl: (async () =>
        treeResponse({ 'skills/a': 'sha-1' }, { etag: 'W/"e1"' })) as unknown as typeof fetch,
    });
    expect(cache.repos['o/r@main']!.etag).toBe('W/"e1"');

    const r304 = await checkUpstream([{ key: 'k', skill }], {
      cache,
      fetchImpl: (async () => new Response(null, { status: 304 })) as unknown as typeof fetch,
    });
    expect(r304.statuses['k']).toEqual({ status: 'current' });
    expect(r304.cacheChanged).toBe(false);
  });

  it('non-github provenance gets no status (doctor owns the unknown reporting)', async () => {
    const skill = mkSkill({
      lock: 'project',
      entry: { sourceType: 'gitlab', source: 'o/r', skillPath: 'skills/a/SKILL.md' },
      token: 't',
    });
    const r = await checkUpstream([{ key: 'k', skill }], {
      cache: emptyStalenessCache(),
      fetchImpl: (async () => {
        throw new Error('must not be called');
      }) as unknown as typeof fetch,
    });
    expect(r.statuses['k']).toBeUndefined();
  });

  it('main → master fallback on 404', async () => {
    const skill = mkSkill({
      lock: 'global',
      entry: {
        sourceType: 'github',
        source: 'o/r',
        skillPath: 'skills/a/SKILL.md',
        skillFolderHash: 'sha-1',
      },
      token: 'sha-1',
    });
    let calls = 0;
    const fetchImpl = (async (url: string) => {
      calls++;
      if (String(url).includes('/git/trees/main')) return new Response('nf', { status: 404 });
      return treeResponse({ 'skills/a': 'sha-1' });
    }) as unknown as typeof fetch;
    const r = await checkUpstream([{ key: 'k', skill }], {
      cache: emptyStalenessCache(),
      fetchImpl,
    });
    expect(calls).toBe(2);
    expect(r.statuses['k']).toEqual({ status: 'current' });
  });
});

describe('rate-limit cooldown', () => {
  it('records the reset time and skips API calls until then', async () => {
    const skill = mkSkill({
      lock: 'global',
      entry: {
        sourceType: 'github',
        source: 'o/r',
        skillPath: 'skills/a/SKILL.md',
        skillFolderHash: 'sha-1',
      },
      token: 'sha-1',
    });
    const cache = emptyStalenessCache();
    const resetEpoch = Math.floor(Date.now() / 1000) + 1800;
    const limited = (async () =>
      new Response('limited', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(resetEpoch) },
      })) as unknown as typeof fetch;
    const r1 = await checkUpstream([{ key: 'k', skill }], { cache, fetchImpl: limited });
    expect(r1.statuses['k']!.status).toBe('unchecked-this-pass');
    expect(cache.apiCooldownUntil).toBe(new Date(resetEpoch * 1000).toISOString());

    // Second pass during cooldown must not call fetch at all.
    let called = 0;
    const spy = (async () => {
      called++;
      return new Response('x', { status: 500 });
    }) as unknown as typeof fetch;
    const r2 = await checkUpstream([{ key: 'k', skill }], { cache, fetchImpl: spy });
    expect(called).toBe(0);
    expect(r2.statuses['k']!.status).toBe('unchecked-this-pass');
    expect((r2.statuses['k'] as { detail?: string }).detail).toMatch(/resume after/);
  });
});
