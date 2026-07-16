// Headless test of the exact wizard path: register projects → refresh →
// save preset → plan against multiple projects. Runs without Electron
// (StateService only uses node + core).
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StateService } from './state.js';

let base: string;
let service: StateService;
const roots: string[] = [];

const skillMd = (name: string) => `---\nname: ${name}\ndescription: d\n---\nb`;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'si2-state-'));
  for (const proj of ['leveling0', 'blueprint1']) {
    const root = join(base, proj);
    roots.push(root);
    await mkdir(join(root, '.agents', 'skills'), { recursive: true });
  }
  // one project already has a skill with a claude placement-style copy
  const existing = join(roots[0]!, '.agents', 'skills', 'grill-me');
  await mkdir(existing, { recursive: true });
  await writeFile(join(existing, 'SKILL.md'), skillMd('grill-me'));

  service = new StateService(join(base, 'sidecar'));
  await service.init();
  for (const root of roots) await service.addProject(root);
  await service.refresh();
});

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

describe('StateService preset planning (the apply-wizard path)', () => {
  it('plans a preset with a spaces-in-name across multiple projects', async () => {
    await service.upsertPreset({
      name: 'grill sesuka mungkin sama frontend',
      items: [{ source: 'mattpocock/skills', skill: 'grill-me', agents: ['claude-code'] }],
    });

    for (const root of roots) {
      const plan = await service.planPreset('grill sesuka mungkin sama frontend', root, 'merge');
      expect(plan).not.toBeNull();
    }

    const p0 = await service.planPreset('grill sesuka mungkin sama frontend', roots[0]!, 'merge');
    const p1 = await service.planPreset('grill sesuka mungkin sama frontend', roots[1]!, 'merge');
    // project 0 has grill-me canonically but no claude-code placement → add for that agent
    expect(p0!.adds).toEqual([
      { skill: 'grill-me', source: 'mattpocock/skills', agents: ['claude-code'] },
    ]);
    // project 1 has nothing → full add
    expect(p1!.adds).toHaveLength(1);
  });

  it('returns null (not a hang) for unknown presets or unregistered roots', async () => {
    expect(await service.planPreset('nope', roots[0]!, 'merge')).toBeNull();
    expect(
      await service.planPreset('grill sesuka mungkin sama frontend', '/not/registered', 'merge'),
    ).toBeNull();
  });
});
