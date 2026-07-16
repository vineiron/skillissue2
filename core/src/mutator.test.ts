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

// Models the REAL CLI's verified semantics (.plans/02, .plans/06):
// add: -s flags select skills. remove: skill names are POSITIONAL (-s is
// silently ignored); no -a → remove named skills incl. canonical; -a <agent>
// → exit-0 no-op when other agents exist (the lying mode); --all → remove
// EVERY installed skill (the footgun that caused incident .plans/06).
const FAKE_CLI = `
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
const cmd = args[0];
const rest = args.slice(1);
const canonical = join(process.cwd(), '.agents', 'skills');
if (cmd === 'add') {
  const skills = [];
  for (let i = 0; i < rest.length; i++) if (rest[i] === '-s') skills.push(rest[i + 1]);
  for (const s of skills) {
    const d = join(canonical, s);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'SKILL.md'), 'name: ' + s);
    console.log('installed ' + s);
  }
} else if (cmd === 'remove') {
  const positional = [];
  let hasAgent = false;
  for (let i = 0; i < rest.length; i++) {
    const t = rest[i];
    if (t === '-a' || t === '--agent') { hasAgent = true; i++; }
    else if (!t.startsWith('-')) positional.push(t);
  }
  if (rest.includes('--all')) {
    for (const s of readdirSync(canonical)) rmSync(join(canonical, s), { recursive: true, force: true });
    console.log('Successfully removed all skill(s)');
  } else if (hasAgent) {
    console.log('Successfully removed ' + positional.length + ' skill(s)'); // lies, deletes nothing
  } else {
    for (const s of positional) rmSync(join(canonical, s), { recursive: true, force: true });
    console.log('Successfully removed ' + positional.length + ' skill(s)');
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
      skills: ['alpha', 'beta'],
      agents: ['codex'],
    });
    expect(report.result.code).toBe(0);
    expect(report.verified).toBe(true);
    expect(report.result.lines.some((l) => l.line.includes('installed alpha'))).toBe(true);
  });

  it('exit-0 no-op remove (per-agent mode) is caught by disk verification', async () => {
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

  it('remove-for-all-agents removes ONLY the named skill — siblings survive (incident .plans/06)', async () => {
    const report = await removeSkills({
      entry: fakeCli,
      projectDir: proj,
      skills: ['alpha'],
      agents: 'all',
      expectSurvivePaths: [join(proj, '.agents', 'skills', 'beta')],
    });
    expect(report.verified).toBe(true);
    expect(report.notes.join(' ')).toMatch(/canonical folder removed/);
    expect(report.notes.join(' ')).not.toMatch(/COLLATERAL/);
  });

  it('collateral removal trips the survive check', async () => {
    // Re-add alpha, then simulate the --all footgun by asking the fake CLI
    // directly; the survive-check must catch a vanished sibling.
    await addSkills({
      entry: fakeCli,
      projectDir: proj,
      source: 'o/r',
      skills: ['alpha'],
      agents: ['codex'],
    });
    const { spawnStreaming } = await import('./spawn.js');
    await spawnStreaming(process.execPath, [fakeCli, 'remove', '--all', '-y'], { cwd: proj });
    const report = await removeSkills({
      entry: fakeCli,
      projectDir: proj,
      skills: ['alpha'],
      agents: 'all',
      expectSurvivePaths: [join(proj, '.agents', 'skills', 'beta')],
    });
    expect(report.verified).toBe(false);
    expect(report.notes.join(' ')).toMatch(/COLLATERAL REMOVAL/);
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
