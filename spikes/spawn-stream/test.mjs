#!/usr/bin/env node
// Spike #1 test suite — run on macOS and Windows (CI: .github/workflows/spike-spawn-stream.yml).
// Exercises: JSON list via npx (A) and direct-entry (B), a real add/remove round-trip,
// the watchdog kill, and partial-line flushing.
import { mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runViaNpx, installCliPrefix, runViaEntry, spawnStreaming, stripAnsi } from './harness.mjs';

const failures = [];
const results = [];
const check = (name, ok, detail = '') => {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures.push(name);
};
const exists = (p) =>
  access(p).then(
    () => true,
    () => false,
  );
const parseJsonOut = (lines) => {
  const text = stripAnsi(
    lines
      .filter((l) => l.stream === 'stdout')
      .map((l) => l.line)
      .join('\n'),
  );
  const start = text.search(/[[{]/);
  if (start === -1) throw new Error(`no JSON in output: ${text.slice(0, 200)}`);
  return JSON.parse(text.slice(start));
};

const proj = await mkdtemp(join(tmpdir(), 'skillissue2-spike1-'));
const prefix = await mkdtemp(join(tmpdir(), 'skillissue2-cli-prefix-'));
console.log(`platform=${process.platform} node=${process.version}\nproj=${proj}\n`);

// 1) Strategy A: npx list --json
let t = Date.now();
try {
  const a = await runViaNpx(['list', '--json'], { cwd: proj, timeoutMs: 180_000 });
  const ms = Date.now() - t;
  check('A: npx list --json exits 0', a.code === 0, `${ms}ms`);
  try {
    parseJsonOut(a.lines);
    check('A: output parses as JSON', true);
  } catch (e) {
    check('A: output parses as JSON', false, String(e).slice(0, 120));
  }
} catch (e) {
  check('A: npx spawn works', false, String(e).slice(0, 200));
}

// 2) Strategy B: install prefix once, then direct-entry list --json
let entry;
t = Date.now();
try {
  entry = await installCliPrefix(prefix);
  check('B: npm install --prefix', true, `${Date.now() - t}ms (one-time)`);
  t = Date.now();
  const b = await runViaEntry(entry, ['list', '--json'], { cwd: proj });
  const ms = Date.now() - t;
  check('B: direct-entry list --json exits 0', b.code === 0, `${ms}ms`);
  try {
    parseJsonOut(b.lines);
    check('B: output parses as JSON', true);
  } catch (e) {
    check('B: output parses as JSON', false, String(e).slice(0, 120));
  }
} catch (e) {
  check('B: install/run prefix entry', false, String(e).slice(0, 200));
}

// 3) Real mutation round-trip via strategy B (the Mutator's future shape)
if (entry) {
  const skillMd = join(proj, '.agents', 'skills', 'deploy-to-vercel', 'SKILL.md');
  t = Date.now();
  const add = await runViaEntry(
    entry,
    ['add', 'vercel-labs/agent-skills', '-s', 'deploy-to-vercel', '-a', 'codex', '-y'],
    { cwd: proj, timeoutMs: 300_000 },
  );
  check(
    'B: add exits 0',
    add.code === 0,
    `${Date.now() - t}ms, ${add.lines.length} lines streamed`,
  );
  check('B: add streamed >0 lines', add.lines.length > 0);
  check('B: SKILL.md installed', await exists(skillMd));
  check('B: skills-lock.json written', await exists(join(proj, 'skills-lock.json')));

  // NOTE (verified): `remove -a <agent>` is a silent no-op for the canonical folder
  // whenever any other universal-dir agent is detected on the machine — exit 0,
  // "Successfully removed", nothing deleted. Only `--all` reliably clears canonical,
  // and even then the project lockfile entry is left behind (stale). The Mutator must
  // verify outcomes on disk, never trust exit codes.
  // Verified semantics (.plans/06): remove takes POSITIONAL names (no -s flag
  // exists), omitting -a targets all agents incl. canonical, and --all means
  // "remove EVERY installed skill" — never use it for targeted removal.
  const rem = await runViaEntry(entry, ['remove', 'deploy-to-vercel', '-y'], {
    cwd: proj,
    timeoutMs: 180_000,
  });
  check('B: targeted remove exits 0', rem.code === 0);
  check('B: SKILL.md gone after targeted remove', !(await exists(skillMd)));
}

// 4) Watchdog: long-running child gets tree-killed at timeout
t = Date.now();
const wd = await spawnStreaming(process.execPath, ['-e', 'setInterval(()=>{},1000)'], {
  timeoutMs: 2000,
});
check('watchdog fires + close resolves', wd.timedOut === true, `${Date.now() - t}ms total`);
check('watchdog: nonzero exit/signal', wd.code !== 0 || wd.signal !== null);

// 5) Partial line without trailing newline is flushed on close
const pl = await spawnStreaming(process.execPath, [
  '-e',
  "process.stdout.write('partial-no-newline')",
]);
check(
  'partial line flushed',
  pl.lines.some((l) => l.line === 'partial-no-newline'),
);

await rm(proj, { recursive: true, force: true });
await rm(prefix, { recursive: true, force: true });

console.log('\n' + results.join('\n'));
if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log('\nAll checks passed.');
