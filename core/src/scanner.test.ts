import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanGlobal, scanProject, type ProjectScan } from './scanner.js';

const skillMd = (name: string, extra = '') =>
  `---\nname: ${name}\ndescription: Test skill. Use when testing.\n---\nBody.${extra}`;

let root: string;
let scan: ProjectScan;
const posixOnly = process.platform !== 'win32';

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'si2-scan-'));

  // Repo marker
  await mkdir(join(root, '.git'), { recursive: true });

  // Canonical skills at root
  const alpha = join(root, '.agents', 'skills', 'alpha');
  await mkdir(join(alpha, 'resources'), { recursive: true });
  await writeFile(
    join(alpha, 'SKILL.md'),
    skillMd('alpha', ' See [script](resources/run.sh) and [gone](missing/nope.md).'),
  );
  await writeFile(join(alpha, 'resources', 'run.sh'), '#!/bin/sh\n');

  const delta = join(root, '.agents', 'skills', 'delta');
  await mkdir(delta, { recursive: true });
  await writeFile(join(delta, 'SKILL.md'), skillMd('delta'));

  // Claude link dir: symlink for alpha, dangling link, and a REAL COPY of delta
  const claude = join(root, '.claude', 'skills');
  await mkdir(claude, { recursive: true });
  if (posixOnly) {
    await symlink(alpha, join(claude, 'alpha'));
    await symlink(join(root, 'nonexistent'), join(claude, 'beta'));
  }
  const deltaCopy = join(claude, 'delta');
  await mkdir(deltaCopy, { recursive: true });
  await writeFile(join(deltaCopy, 'SKILL.md'), skillMd('delta') + ' locally edited copy');

  // Standalone install in Copilot's dir (no canonical counterpart)
  const gamma = join(root, '.github', 'skills', 'gamma');
  await mkdir(gamma, { recursive: true });
  await writeFile(join(gamma, 'SKILL.md'), skillMd('gamma-mismatch'));

  // Nested monorepo package with its own canonical skill named alpha
  const nested = join(root, 'apps', 'web', '.agents', 'skills', 'alpha');
  await mkdir(nested, { recursive: true });
  await writeFile(join(nested, 'SKILL.md'), skillMd('alpha'));

  // Ignored dirs must not be scanned
  const ignored = join(root, 'node_modules', 'pkg', '.agents', 'skills', 'phantom');
  await mkdir(ignored, { recursive: true });
  await writeFile(join(ignored, 'SKILL.md'), skillMd('phantom'));

  // Project lock: alpha tracked + a ghost entry
  await writeFile(
    join(root, 'skills-lock.json'),
    JSON.stringify({
      version: 1,
      skills: {
        alpha: { source: 'o/r', sourceType: 'github', computedHash: 'tok-alpha' },
        ghost: { source: 'o/r', sourceType: 'github', computedHash: 'tok-ghost' },
      },
    }),
  );

  scan = await scanProject(root);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('scanProject', () => {
  it('finds canonical, standalone, and nested skills — not ignored dirs', () => {
    const ids = scan.skills.map((s) => s.alias ?? s.name).sort();
    expect(ids).toEqual(['alpha', 'apps/web:alpha', 'delta', 'gamma']);
  });

  it('detects the repo root', () => {
    expect(scan.repoRoot).toBe(root);
  });

  it.skipIf(!posixOnly)('resolves symlink placements to their canonical owner', () => {
    const alpha = scan.skills.find((s) => s.name === 'alpha' && !s.alias)!;
    expect(alpha.placements).toEqual([
      { agent: 'claude-code', kind: 'symlink', path: join(root, '.claude', 'skills', 'alpha') },
    ]);
  });

  it.skipIf(!posixOnly)('reports dangling symlinks as broken links', () => {
    expect(scan.brokenLinks).toEqual([
      {
        agent: 'claude-code',
        path: join(root, '.claude', 'skills', 'beta'),
        target: '(unresolvable)',
      },
    ]);
  });

  it('detects real-copy placements and hashes the copy separately', () => {
    const delta = scan.skills.find((s) => s.name === 'delta')!;
    expect(delta.placements.map((p) => p.kind)).toContain('copy');
    const copyHash = delta.copyHashes['claude-code']!;
    expect(copyHash).toBeTypeOf('string');
    expect(copyHash).not.toBe(delta.contentHash); // copy was edited → drift visible
  });

  it('flags name↔dir mismatch on the standalone skill', () => {
    const gamma = scan.skills.find((s) => s.name === 'gamma')!;
    expect(gamma.nameDirMismatch).toBe(true);
    expect(gamma.placements[0]).toMatchObject({ agent: 'github-copilot', kind: 'direct' });
  });

  it('reports missing referenced files, not existing ones', () => {
    const alpha = scan.skills.find((s) => s.name === 'alpha' && !s.alias)!;
    expect(alpha.missingRefs).toEqual(['missing/nope.md']);
  });

  it('gives nested skills a directory-qualified alias', () => {
    const nested = scan.skills.find((s) => s.alias === 'apps/web:alpha')!;
    expect(nested.containerRel).toBe('apps/web');
    expect(nested.name).toBe('alpha');
  });

  it('attaches provenance from the lock and reports orphaned entries', () => {
    const alpha = scan.skills.find((s) => s.name === 'alpha' && !s.alias)!;
    expect(alpha.provenance?.token).toBe('tok-alpha');
    expect(scan.orphanedLockEntries).toEqual(['ghost']);
  });
});

describe('scanGlobal', () => {
  it('scans home-relative canonical and link dirs', async () => {
    const home = await mkdtemp(join(tmpdir(), 'si2-home-'));
    const g = join(home, '.agents', 'skills', 'globalskill');
    await mkdir(g, { recursive: true });
    await writeFile(join(g, 'SKILL.md'), skillMd('globalskill'));
    await writeFile(
      join(home, '.agents', '.skill-lock.json'),
      JSON.stringify({
        version: 3,
        skills: { globalskill: { source: 'o/r', skillFolderHash: 'tree-1' } },
      }),
    );
    const gs = await scanGlobal({ home });
    expect(gs.skills.map((s) => s.name)).toEqual(['globalskill']);
    expect(gs.skills[0]!.scope).toBe('global');
    expect(gs.skills[0]!.provenance?.token).toBe('tree-1');
    await rm(home, { recursive: true, force: true });
  });
});
