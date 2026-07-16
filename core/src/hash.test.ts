import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { computeSkillFolderHash } from './hash.js';

const dirs: string[] = [];
const fixture = async () => {
  const d = await mkdtemp(join(tmpdir(), 'si2-hash-'));
  dirs.push(d);
  return d;
};
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

// Golden vector generated with spikes/computed-hash/hash.mjs, which itself was
// verified byte-exact against a real `skills` CLI disk-path install.
const GOLDEN = 'a85fca3e8db80cb7cbddda6c32c590e7c96bbc0d19c429e97e3538a09b9bc5e0';

async function writeGoldenFixture(d: string) {
  await mkdir(join(d, 'resources'), { recursive: true });
  await writeFile(join(d, 'SKILL.md'), 'hello skill\n');
  await writeFile(join(d, 'resources', 'b.txt'), 'bb');
  await writeFile(join(d, 'Zeta.txt'), 'zeta');
  await mkdir(join(d, '.git'), { recursive: true });
  await writeFile(join(d, '.git', 'config'), 'ignored');
}

describe('computeSkillFolderHash', () => {
  it('matches the golden vector (recipe parity with the skills CLI)', async () => {
    const d = await fixture();
    await writeGoldenFixture(d);
    expect(await computeSkillFolderHash(d)).toBe(GOLDEN);
  });

  it('.git contents do not affect the hash', async () => {
    const d = await fixture();
    await writeGoldenFixture(d);
    await writeFile(join(d, '.git', 'other'), 'still ignored');
    expect(await computeSkillFolderHash(d)).toBe(GOLDEN);
  });

  it('is sensitive to renames (path is part of the hash)', async () => {
    const d = await fixture();
    await writeGoldenFixture(d);
    await rm(join(d, 'Zeta.txt'));
    await writeFile(join(d, 'Yeta.txt'), 'zeta');
    expect(await computeSkillFolderHash(d)).not.toBe(GOLDEN);
  });

  it.skipIf(process.platform === 'win32')('symlinked files are excluded', async () => {
    const d = await fixture();
    await writeGoldenFixture(d);
    await symlink(join(d, 'SKILL.md'), join(d, 'link.md'));
    expect(await computeSkillFolderHash(d)).toBe(GOLDEN);
  });
});
