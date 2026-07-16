// Phase 2 exit criterion (plan.md): the full read-side pipeline over a real
// on-disk fixture fleet — scan → baseline reconcile → doctor — asserting the
// exact finding set, twice (first sight, then steady state).
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { reconcileBaselines } from './baseline.js';
import { runDoctor } from './doctor.js';
import { scanProject } from './scanner.js';
import { type BaselinesFile } from './sidecar.js';

let root: string;
const baselines: BaselinesFile = { version: 1, entries: {} };

const skillMd = (name: string) => `---\nname: ${name}\ndescription: d. Use when testing.\n---\nb`;

async function pipeline() {
  const scan = await scanProject(root);
  const { events } = reconcileBaselines(scan.root, scan.skills, baselines);
  const findings = runDoctor({ projects: [scan], baselines, events });
  return { scan, findings };
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'si2-integ-'));
  const good = join(root, '.agents', 'skills', 'good');
  await mkdir(good, { recursive: true });
  await writeFile(join(good, 'SKILL.md'), skillMd('good'));

  const broken = join(root, '.agents', 'skills', 'broken');
  await mkdir(broken, { recursive: true });
  await writeFile(join(broken, 'SKILL.md'), '---\nname: [oops\n---\nb');

  await writeFile(
    join(root, 'skills-lock.json'),
    JSON.stringify({
      version: 1,
      skills: { ghost: { source: 'o/r', sourceType: 'github', computedHash: 'x' } },
    }),
  );
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('full read-side pipeline', () => {
  it('first pass: snapshots baselines, reports exactly the expected findings', async () => {
    const { findings } = await pipeline();
    const byType = (t: string) => findings.filter((f) => f.type === t);

    expect(byType('broken-frontmatter').map((f) => f.skill)).toEqual(['broken']);
    expect(byType('orphaned-lock-entry').map((f) => f.skill)).toEqual(['ghost']);
    expect(
      byType('baseline-unknown')
        .map((f) => f.skill)
        .sort(),
    ).toEqual(['broken', 'good']);
    expect(byType('staleness-unknown')).toHaveLength(2); // no provenance for either
    expect(byType('locally-modified')).toHaveLength(0);
    expect(byType('diverged')).toHaveLength(0);
  });

  it('second pass: baselines held, baseline-unknown resolves, nothing false-fires', async () => {
    const { findings } = await pipeline();
    expect(findings.filter((f) => f.type === 'baseline-unknown')).toHaveLength(0);
    expect(findings.filter((f) => f.type === 'locally-modified')).toHaveLength(0);
  });

  it('a real edit after baselining is detected', async () => {
    await writeFile(join(root, '.agents', 'skills', 'good', 'SKILL.md'), skillMd('good') + ' EDIT');
    const { findings } = await pipeline();
    const mods = findings.filter((f) => f.type === 'locally-modified');
    expect(mods.map((f) => f.skill)).toEqual(['good']);
  });
});
