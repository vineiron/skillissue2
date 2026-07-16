// Hermetic mutator tests: a FAKE CLI script mimics the real one's verified
// behaviors — including the exit-0 no-op remove (.plans/02). The real-CLI
// round-trip lives in spikes/spawn-stream (CI-validated); these tests keep
// core's suite offline and fast.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addSkills, removeSkills } from './mutator.js';
import { spawnStreaming } from './spawn.js';

let dir: string;
let fakeCli: string;
let proj: string;

// argv: <cmd> ... — add creates canonical skill dirs; remove without --all
// exits 0 WITHOUT deleting (the real CLI's verified no-op mode); --all deletes.
const FAKE_CLI = `
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
const cmd = args[0];
const skills = [];
for (let i = 0; i < args.length; i++) if (args[i] === '-s') skills.push(args[i + 1]);
if (cmd === 'add') {
  for (const s of skills) {
    const d = join(process.cwd(), '.agents', 'skills', s);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'SKILL.md'), '---\\nname: ' + s + '\\ndescription: d\\n---\\nb');
    console.log('installed ' + s);
  }
} else if (cmd === 'remove') {
  if (args.includes('--all')) {
    for (const s of skills) rmSync(join(process.cwd(), '.agents', 'skills', s), { recursive: true, force: true });
    console.log('Successfully removed ' + skills.length + ' skill(s)');
  } else {
    console.log('Successfully removed ' + skills.length + ' skill(s)'); // lies, deletes nothing
  }
}
process.exit(0);
`;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'si2-mut-'));
  fakeCli = join(dir, 'fake-cli.mjs');
  await writeFile(fakeCli, FAKE_CLI);
  proj = join(dir, 'proj');
  await mkdir(proj, { recursive: true });
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('mutator (against the fake CLI)', () => {
  it('add verifies canonical SKILL.md on disk', async () => {
    const report = await addSkills({
      entry: fakeCli,
      projectDir: proj,
      source: 'o/r',
      skills: ['alpha'],
      agents: ['codex'],
    });
    expect(report.result.code).toBe(0);
    expect(report.verified).toBe(true);
    expect(report.result.lines.some((l) => l.line.includes('installed alpha'))).toBe(true);
  });

  it('exit-0 no-op remove is caught by disk verification', async () => {
    const report = await removeSkills({
      entry: fakeCli,
      projectDir: proj,
      skills: ['alpha'],
      agents: ['codex'],
      expectGonePaths: [join(proj, '.agents', 'skills', 'alpha')],
    });
    expect(report.result.code).toBe(0); // the CLI claims success…
    expect(report.verified).toBe(false); // …but the disk says otherwise
    expect(report.notes.join(' ')).toMatch(/STILL EXISTS/);
  });

  it('remove --all verifies the canonical folder is gone', async () => {
    const report = await removeSkills({
      entry: fakeCli,
      projectDir: proj,
      skills: ['alpha'],
      agents: 'all',
    });
    expect(report.verified).toBe(true);
    expect(report.notes.join(' ')).toMatch(/canonical folder removed/);
  });
});

describe('spawnStreaming (core port of the spike harness)', () => {
  it('flushes a trailing partial line on close', async () => {
    const r = await spawnStreaming(process.execPath, ['-e', "process.stdout.write('partial')"]);
    expect(r.lines.some((l) => l.line === 'partial')).toBe(true);
  });

  it('watchdog tree-kills and still resolves', async () => {
    const r = await spawnStreaming(process.execPath, ['-e', 'setInterval(()=>{},1000)'], {
      timeoutMs: 1500,
    });
    expect(r.timedOut).toBe(true);
  });
});
