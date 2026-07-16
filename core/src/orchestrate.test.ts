import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { collectSnapshot } from './orchestrate.js';
import { loadRegistry, saveRegistry } from './sidecar.js';

let base: string;
let proj: string;
let home: string;
let sidecar: string;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'si2-orch-'));
  proj = join(base, 'proj');
  home = join(base, 'home');
  sidecar = join(base, 'sidecar');
  const skill = join(proj, '.agents', 'skills', 'one');
  await mkdir(skill, { recursive: true });
  await writeFile(join(skill, 'SKILL.md'), '---\nname: one\ndescription: d\n---\nb');
  await mkdir(home, { recursive: true });
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

describe('collectSnapshot', () => {
  it('scans, baselines, doctors, and persists the sidecar', async () => {
    const snap = await collectSnapshot({ projectDirs: [proj], home, sidecarDir: sidecar });
    expect(snap.projects[0]!.skills.map((s) => s.name)).toEqual(['one']);
    expect(snap.findings.some((f) => f.type === 'baseline-unknown')).toBe(true);
    expect(snap.stalenessRan).toBe(false);
    await expect(access(join(sidecar, 'baselines.json'))).resolves.toBeUndefined();
  });

  it('is stable on the second pass (no baseline-unknown churn)', async () => {
    const snap = await collectSnapshot({ projectDirs: [proj], home, sidecarDir: sidecar });
    expect(snap.findings.some((f) => f.type === 'baseline-unknown')).toBe(false);
    expect(snap.findings.some((f) => f.type === 'locally-modified')).toBe(false);
  });
});

describe('projects registry', () => {
  it('round-trips and defaults to empty', async () => {
    const file = join(base, 'projects.json');
    expect((await loadRegistry(file)).projects).toEqual([]);
    await saveRegistry(file, {
      version: 1,
      projects: [{ path: '/x', addedAt: '2026-07-16T00:00:00.000Z' }],
    });
    expect((await loadRegistry(file)).projects[0]!.path).toBe('/x');
  });
});
