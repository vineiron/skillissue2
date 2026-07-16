import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { diffSkillAgainstUpstream, unifiedLines } from './diff.js';

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe('unifiedLines', () => {
  it('marks local-only as -, upstream-only as +, shared as space', () => {
    expect(unifiedLines('a\nb\nc', 'a\nX\nc')).toEqual([' a', '-b', '+X', ' c']);
  });

  it('handles pure additions and removals', () => {
    expect(unifiedLines('a', 'a\nb')).toEqual([' a', '+b']);
    expect(unifiedLines('a\nb', 'a')).toEqual([' a', '-b']);
  });
});

describe('diffSkillAgainstUpstream', () => {
  const treeResponse = (blobs: Array<{ path: string; size?: number }>) =>
    new Response(JSON.stringify({ tree: blobs.map((b) => ({ ...b, type: 'blob' })) }), {
      status: 200,
    });

  it('classifies modified / only-upstream / only-local / unchanged', async () => {
    const local = await mkdtemp(join(tmpdir(), 'si2-diff-'));
    dirs.push(local);
    await mkdir(local, { recursive: true });
    await writeFile(join(local, 'SKILL.md'), 'hello\nlocal-edit\n');
    await writeFile(join(local, 'local-only.txt'), 'mine');

    const upstreamContents: Record<string, string> = {
      'skills/x/SKILL.md': 'hello\nupstream-version\n',
      'skills/x/new-file.md': 'brand new',
    };
    const fetchImpl = (async (url: string) => {
      const u = String(url);
      if (u.includes('/git/trees/')) {
        return treeResponse([{ path: 'skills/x/SKILL.md' }, { path: 'skills/x/new-file.md' }]);
      }
      const path = u.split('/main/')[1]!;
      return new Response(upstreamContents[path] ?? '', { status: 200 });
    }) as unknown as typeof fetch;

    const diff = await diffSkillAgainstUpstream(
      local,
      { repo: 'o/r', skillPath: 'skills/x/SKILL.md' },
      { fetchImpl },
    );
    const byPath = Object.fromEntries(diff.files.map((f) => [f.path, f]));
    expect(byPath['SKILL.md']!.status).toBe('modified');
    expect(byPath['SKILL.md']!.lines).toContain('-local-edit');
    expect(byPath['SKILL.md']!.lines).toContain('+upstream-version');
    expect(byPath['new-file.md']!.status).toBe('only-upstream');
    expect(byPath['local-only.txt']!.status).toBe('only-local');
  });

  it('degrades honestly on rate limit', async () => {
    const local = await mkdtemp(join(tmpdir(), 'si2-diff-'));
    dirs.push(local);
    const fetchImpl = (async () =>
      new Response('nope', { status: 403 })) as unknown as typeof fetch;
    const diff = await diffSkillAgainstUpstream(
      local,
      { repo: 'o/r', skillPath: 'skills/x/SKILL.md' },
      { fetchImpl },
    );
    expect(diff.unavailable).toMatch(/rate limit/);
  });
});
