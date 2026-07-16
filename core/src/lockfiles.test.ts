import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { lockToken, readGlobalLock, readProjectLock } from './lockfiles.js';

const dirs: string[] = [];
const fixture = async () => {
  const d = await mkdtemp(join(tmpdir(), 'si2-lock-'));
  dirs.push(d);
  return d;
};
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe('readProjectLock', () => {
  it('reads a valid v1 lock (real-world shape from spike #2)', async () => {
    const d = await fixture();
    await writeFile(
      join(d, 'skills-lock.json'),
      JSON.stringify({
        version: 1,
        skills: {
          'deploy-to-vercel': {
            source: 'vercel-labs/agent-skills',
            sourceType: 'github',
            skillPath: 'skills/deploy-to-vercel/SKILL.md',
            computedHash: 'abc123',
          },
        },
      }),
    );
    const r = await readProjectLock(d);
    expect(r.status).toBe('ok');
    if (r.status === 'ok') {
      expect(r.entries['deploy-to-vercel']!.sourceType).toBe('github');
      expect(lockToken(r.entries['deploy-to-vercel']!)).toBe('abc123');
    }
  });

  it('reports missing without throwing', async () => {
    const d = await fixture();
    expect((await readProjectLock(d)).status).toBe('missing');
  });

  it('reports unparseable JSON', async () => {
    const d = await fixture();
    await writeFile(join(d, 'skills-lock.json'), '{nope');
    expect((await readProjectLock(d)).status).toBe('unparseable');
  });

  it('refuses unknown versions instead of guessing (format already broke once)', async () => {
    const d = await fixture();
    await writeFile(join(d, 'skills-lock.json'), JSON.stringify({ version: 2, skills: {} }));
    const r = await readProjectLock(d);
    expect(r.status).toBe('unsupported-version');
  });

  it('preserves unknown fields on entries', async () => {
    const d = await fixture();
    await writeFile(
      join(d, 'skills-lock.json'),
      JSON.stringify({ version: 1, skills: { x: { computedHash: 'h', futureField: 42 } } }),
    );
    const r = await readProjectLock(d);
    if (r.status === 'ok') expect(r.entries['x']!['futureField']).toBe(42);
  });
});

describe('readGlobalLock', () => {
  it('reads a valid v3 lock and exposes the tree-SHA token', async () => {
    const d = await fixture();
    const p = join(d, '.skill-lock.json');
    await writeFile(
      p,
      JSON.stringify({
        version: 3,
        skills: { g: { source: 'o/r', skillFolderHash: 'tree-sha', installedAt: 'x' } },
      }),
    );
    const r = await readGlobalLock(p);
    expect(r.status).toBe('ok');
    if (r.status === 'ok') expect(lockToken(r.entries['g']!)).toBe('tree-sha');
  });

  it('rejects v2 (the CLI itself wipes those)', async () => {
    const d = await fixture();
    const p = join(d, '.skill-lock.json');
    await writeFile(p, JSON.stringify({ version: 2, skills: {} }));
    expect((await readGlobalLock(p)).status).toBe('unsupported-version');
  });
});

describe('removeProjectLockEntries (D17 amendment: clean our own removes)', () => {
  it('deletes exactly the named keys, preserves the rest sorted', async () => {
    const d = await fixture();
    const { removeProjectLockEntries } = await import('./lockfiles.js');
    await writeFile(
      join(d, 'skills-lock.json'),
      JSON.stringify({
        version: 1,
        skills: { zeta: { computedHash: 'z' }, alpha: { computedHash: 'a', future: 1 } },
      }),
    );
    const r = await removeProjectLockEntries(d, ['zeta', 'not-present']);
    expect(r).toEqual({ status: 'cleaned', removed: ['zeta'] });
    const after = await readProjectLock(d);
    if (after.status === 'ok') {
      expect(Object.keys(after.entries)).toEqual(['alpha']);
      expect(after.entries['alpha']!['future']).toBe(1); // unknown fields preserved
    }
  });

  it('never touches unsupported versions', async () => {
    const d = await fixture();
    const { removeProjectLockEntries } = await import('./lockfiles.js');
    const raw = JSON.stringify({ version: 2, skills: { x: {} } });
    await writeFile(join(d, 'skills-lock.json'), raw);
    const r = await removeProjectLockEntries(d, ['x']);
    expect(r.status).toBe('unsupported-version');
    const { readFile: rf } = await import('node:fs/promises');
    expect(await rf(join(d, 'skills-lock.json'), 'utf8')).toBe(raw);
  });
});
