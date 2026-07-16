import { describe, expect, it } from 'vitest';
import { reconcileBaselines } from './baseline.js';
import { runDoctor, type DoctorInput } from './doctor.js';
import { parseSkillMd } from './frontmatter.js';
import type { GlobalScan, ProjectScan, ScannedSkill } from './scanner.js';
import { skillKey, type BaselinesFile } from './sidecar.js';

const GOOD_MD = parseSkillMd('---\nname: x\ndescription: d\n---\nbody');

function mkSkill(over: Partial<ScannedSkill> & { name: string }): ScannedSkill {
  return {
    scope: 'project',
    canonicalPath: `/p/.agents/skills/${over.name}`,
    containerRel: '',
    contentHash: 'hash-clean',
    hasSkillMd: true,
    skillMd: { ...GOOD_MD, name: over.name },
    nameDirMismatch: false,
    missingRefs: [],
    placements: [],
    copyHashes: {},
    ...over,
  };
}

function mkProject(skills: ScannedSkill[], over: Partial<ProjectScan> = {}): ProjectScan {
  return {
    root: '/p',
    repoRoot: '/p',
    skills,
    brokenLinks: [],
    lock: { status: 'missing', path: '/p/skills-lock.json' },
    orphanedLockEntries: [],
    ...over,
  };
}

const emptyBaselines = (): BaselinesFile => ({ version: 1, entries: {} });

function scanAndDoctor(
  skills: ScannedSkill[],
  opts: {
    baselines?: BaselinesFile;
    upstream?: DoctorInput['upstream'];
    global?: GlobalScan;
    project?: Partial<ProjectScan>;
  } = {},
) {
  const baselines = opts.baselines ?? emptyBaselines();
  const project = mkProject(skills, opts.project);
  const { events } = reconcileBaselines('/p', skills, baselines);
  const findings = runDoctor({
    projects: [project],
    global: opts.global,
    baselines,
    events,
    upstream: opts.upstream,
  });
  return { findings, baselines };
}

const types = (f: { type: string }[]) => f.map((x) => x.type);

describe('baseline reconciliation + doctor (the false-positive protections)', () => {
  it('first sight without provenance → baseline-unknown, never locally-modified', () => {
    const { findings } = scanAndDoctor([mkSkill({ name: 'a' })]);
    expect(types(findings)).toContain('baseline-unknown');
    expect(types(findings)).not.toContain('locally-modified');
  });

  it('blob-install lock mismatch is inconclusive, not modified (spike #2 rule)', () => {
    const skill = mkSkill({
      name: 'a',
      contentHash: 'disk-hash',
      provenance: {
        lock: 'project',
        entry: { computedHash: 'opaque-server-hash' },
        token: 'opaque-server-hash',
      },
    });
    const { findings } = scanAndDoctor([skill]);
    expect(types(findings)).toContain('baseline-unknown');
    expect(types(findings)).not.toContain('locally-modified');
  });

  it('disk-path lock match → confirmed baseline, no findings about modification', () => {
    const skill = mkSkill({
      name: 'a',
      contentHash: 'match',
      provenance: { lock: 'project', entry: { computedHash: 'match' }, token: 'match' },
    });
    const { findings, baselines } = scanAndDoctor([skill]);
    expect(types(findings)).not.toContain('baseline-unknown');
    expect(types(findings)).not.toContain('locally-modified');
    expect(baselines.entries[skillKey('/p', skill)]!.origin).toBe('confirmed-lock');
  });

  it('edit after baseline → locally-modified (upstream unknown ⇒ warning)', () => {
    const skill = mkSkill({
      name: 'a',
      contentHash: 'match',
      provenance: { lock: 'project', entry: { computedHash: 'match' }, token: 'match' },
    });
    const { baselines } = scanAndDoctor([skill]); // establishes baseline
    const edited = { ...skill, contentHash: 'edited' };
    const { findings } = scanAndDoctor([edited], { baselines });
    const mod = findings.find((f) => f.type === 'locally-modified')!;
    expect(mod.severity).toBe('warning');
    expect(mod.evidence).toMatch(/upstream status is unknown/);
  });

  it('external CLI update (token changed) re-baselines silently — the review blocker', () => {
    const skill = mkSkill({
      name: 'a',
      contentHash: 'v1-disk',
      provenance: { lock: 'project', entry: { computedHash: 'v1-disk' }, token: 'v1-disk' },
    });
    const { baselines } = scanAndDoctor([skill]);
    // User runs `npx skills update` outside our app: disk AND token change together.
    const updated = mkSkill({
      name: 'a',
      contentHash: 'v2-disk',
      provenance: { lock: 'project', entry: { computedHash: 'v2-token' }, token: 'v2-token' },
    });
    const { findings, baselines: after } = scanAndDoctor([updated], { baselines });
    expect(types(findings)).not.toContain('locally-modified');
    expect(types(findings)).not.toContain('baseline-unknown');
    expect(after.entries[skillKey('/p', updated)]!.origin).toBe('external-update');
    expect(after.entries[skillKey('/p', updated)]!.baselineHash).toBe('v2-disk');
  });

  it('modified + outdated = diverged (error); outdated alone stays outdated', () => {
    const skill = mkSkill({
      name: 'a',
      contentHash: 'match',
      provenance: { lock: 'project', entry: { computedHash: 'match' }, token: 'match' },
    });
    const { baselines } = scanAndDoctor([skill]);
    const key = skillKey('/p', skill);

    const outdatedOnly = scanAndDoctor([skill], {
      baselines,
      upstream: { [key]: { status: 'outdated' } },
    });
    expect(types(outdatedOnly.findings)).toContain('outdated');
    expect(types(outdatedOnly.findings)).not.toContain('diverged');

    const edited = { ...skill, contentHash: 'edited' };
    const diverged = scanAndDoctor([edited], {
      baselines,
      upstream: { [key]: { status: 'outdated' } },
    });
    expect(types(diverged.findings)).toContain('diverged');
    expect(types(diverged.findings)).not.toContain('outdated');
  });

  it('copy placements: edited copy = locally-modified; stale copy = copy-drift', () => {
    const withCopy = mkSkill({
      name: 'a',
      contentHash: 'canon-v1',
      copyHashes: { 'claude-code': 'copy-v1' },
      provenance: { lock: 'project', entry: { computedHash: 'tok' }, token: 'tok' },
    });
    const { baselines } = scanAndDoctor([withCopy]); // records placement baseline copy-v1

    const editedCopy = { ...withCopy, copyHashes: { 'claude-code': 'copy-EDITED' } };
    const r1 = scanAndDoctor([editedCopy], { baselines });
    const mod = r1.findings.find((f) => f.type === 'locally-modified' && f.agent === 'claude-code');
    expect(mod).toBeDefined();

    // Canonical moved ahead, copy untouched → drift (not a user edit)
    const canonAhead = {
      ...withCopy,
      contentHash: 'canon-v2',
      provenance: { lock: 'project' as const, entry: { computedHash: 'tok2' }, token: 'tok2' },
    };
    const r2 = scanAndDoctor([canonAhead], { baselines });
    expect(types(r2.findings)).toContain('copy-drift');
  });
});

describe('doctor integrity & inventory checks', () => {
  it('flags broken frontmatter, name mismatch, and missing refs', () => {
    const bad = mkSkill({
      name: 'bad',
      skillMd: parseSkillMd('---\nlicense: MIT\n---\nbody'),
      nameDirMismatch: true,
      missingRefs: ['gone.md'],
    });
    const { findings } = scanAndDoctor([bad]);
    const t = types(findings);
    expect(t).toContain('broken-frontmatter');
    expect(t).toContain('name-dir-mismatch');
    expect(t).toContain('missing-referenced-file');
  });

  it('reports broken links and orphaned lock entries from the scan', () => {
    const { findings } = scanAndDoctor([], {
      project: {
        brokenLinks: [
          { agent: 'claude-code', path: '/p/.claude/skills/x', target: '(unresolvable)' },
        ],
        orphanedLockEntries: ['ghost'],
      },
    });
    expect(types(findings)).toContain('broken-link');
    expect(types(findings)).toContain('orphaned-lock-entry');
  });

  it('staleness honesty: no upstream data → staleness-unknown, never silence', () => {
    const { findings } = scanAndDoctor([mkSkill({ name: 'a' })]);
    const su = findings.find((f) => f.type === 'staleness-unknown')!;
    expect(su.evidence).toMatch(/no install provenance/);
  });

  it('rate-limit degradation surfaces as unchecked-this-pass', () => {
    const skill = mkSkill({ name: 'a' });
    const { findings } = scanAndDoctor([skill], {
      upstream: { [skillKey('/p', skill)]: { status: 'unchecked-this-pass' } },
    });
    expect(types(findings)).toContain('unchecked-this-pass');
  });

  it('global vs project same name → duplicate-shadowed with precedence disclosure', () => {
    const proj = mkSkill({ name: 'dup', contentHash: 'A' });
    const glob = mkSkill({ name: 'dup', scope: 'global', contentHash: 'B' });
    const globalScan: GlobalScan = {
      home: '/h',
      skills: [glob],
      brokenLinks: [],
      lock: { status: 'missing', path: '/h/.agents/.skill-lock.json' },
      orphanedLockEntries: [],
    };
    const { findings } = scanAndDoctor([proj], { global: globalScan });
    const dup = findings.find((f) => f.type === 'duplicate-shadowed')!;
    expect(dup.severity).toBe('warning'); // different content
    expect(dup.evidence).toMatch(/undocumented: verify manually/);
    expect(dup.evidence).toMatch(/global shadows project/);
  });

  it('nested aliased skills do not count as collisions', () => {
    const nested = mkSkill({ name: 'dup', alias: 'apps/web:dup', containerRel: 'apps/web' });
    const glob = mkSkill({ name: 'dup', scope: 'global' });
    const globalScan: GlobalScan = {
      home: '/h',
      skills: [glob],
      brokenLinks: [],
      lock: { status: 'missing', path: '/h/.agents/.skill-lock.json' },
      orphanedLockEntries: [],
    };
    const { findings } = scanAndDoctor([nested], { global: globalScan });
    expect(types(findings)).not.toContain('duplicate-shadowed');
  });
});
