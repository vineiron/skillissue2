import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadBaselines, saveBaselines, type BaselinesFile } from './sidecar.js';

const dirs: string[] = [];
const fixture = async () => {
  const d = await mkdtemp(join(tmpdir(), 'si2-side-'));
  dirs.push(d);
  return d;
};
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe('sidecar baselines file', () => {
  it('round-trips through save/load', async () => {
    const d = await fixture();
    const file = join(d, 'baselines.json');
    const data: BaselinesFile = {
      version: 1,
      entries: {
        'project /p  a': {
          baselineHash: 'h',
          observedLockToken: 't',
          placementHashes: { 'claude-code': 'c' },
          recordedAt: '2026-07-16T00:00:00.000Z',
          origin: 'confirmed-lock',
        },
      },
    };
    await saveBaselines(file, data);
    expect(await loadBaselines(file)).toEqual(data);
  });

  it('missing file → empty store', async () => {
    const d = await fixture();
    expect(await loadBaselines(join(d, 'nope.json'))).toEqual({ version: 1, entries: {} });
  });

  it('unknown version → backed up, fresh store (never guess)', async () => {
    const d = await fixture();
    const file = join(d, 'baselines.json');
    await writeFile(file, JSON.stringify({ version: 99, entries: { x: {} } }));
    const loaded = await loadBaselines(file);
    expect(loaded.entries).toEqual({});
    const names = await readdir(d);
    expect(names.some((n) => n.startsWith('baselines.json.bak-'))).toBe(true);
  });
});
