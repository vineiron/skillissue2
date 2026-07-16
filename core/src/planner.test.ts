import { describe, expect, it } from 'vitest';
import type { DoctorFinding } from './model.js';
import { gateUpdates, planPresetApply, type Preset } from './planner.js';
import type { ProjectScan, ScannedSkill } from './scanner.js';

function mkSkill(name: string, over: Partial<ScannedSkill> = {}): ScannedSkill {
  return {
    name,
    scope: 'project',
    canonicalPath: `/p/.agents/skills/${name}`,
    containerRel: '',
    contentHash: 'h',
    hasSkillMd: true,
    skillMd: null,
    nameDirMismatch: false,
    missingRefs: [],
    placements: [],
    copyHashes: {},
    ...over,
  };
}

function mkScan(skills: ScannedSkill[]): ProjectScan {
  return {
    root: '/p',
    repoRoot: '/p',
    skills,
    brokenLinks: [],
    lock: { status: 'missing', path: '/p/skills-lock.json' },
    orphanedLockEntries: [],
  };
}

const preset: Preset = {
  name: 'web-team',
  items: [
    { source: 'o/r', skill: 'wanted', agents: ['claude-code'] },
    { source: 'o/r', skill: 'also-wanted', agents: ['claude-code'] },
  ],
};

describe('planPresetApply', () => {
  it('merge: adds missing skills, never removes anything', () => {
    const scan = mkScan([mkSkill('unrelated')]);
    const plan = planPresetApply(preset, 'merge', scan);
    expect(plan.adds.map((a) => a.skill).sort()).toEqual(['also-wanted', 'wanted']);
    expect(plan.removals).toEqual([]);
  });

  it('already-installed items are reported untouched, not re-added', () => {
    const installed = mkSkill('wanted', {
      placements: [{ agent: 'claude-code', kind: 'symlink', path: '/p/.claude/skills/wanted' }],
    });
    const plan = planPresetApply(preset, 'merge', mkScan([installed]));
    expect(plan.adds.map((a) => a.skill)).toEqual(['also-wanted']);
    expect(plan.untouched.some((u) => u.skill === 'wanted')).toBe(true);
  });

  it('sync: removes managed-agent placements absent from the preset — the D5 core rule', () => {
    const rogue = mkSkill('rogue', {
      placements: [{ agent: 'claude-code', kind: 'symlink', path: '/p/.claude/skills/rogue' }],
    });
    const plan = planPresetApply(preset, 'sync', mkScan([rogue]));
    expect(plan.removals).toEqual([
      { skill: 'rogue', agent: 'claude-code', placementPath: '/p/.claude/skills/rogue' },
    ]);
    expect(plan.warnings.some((w) => w.includes('canonical folder is kept'))).toBe(true);
  });

  it('sync: a preset managing only claude-code can NEVER remove a cursor-only skill', () => {
    const cursorOnly = mkSkill('cursor-thing', {
      placements: [{ agent: 'cursor', kind: 'symlink', path: '/p/x' }],
    });
    const plan = planPresetApply(preset, 'sync', mkScan([cursorOnly]));
    expect(plan.removals).toEqual([]);
    expect(plan.untouched.some((u) => u.skill === 'cursor-thing')).toBe(true);
  });

  it('apply-time agent filter narrows the managed set', () => {
    const rogue = mkSkill('rogue', {
      placements: [{ agent: 'claude-code', kind: 'symlink', path: '/p/x' }],
    });
    const plan = planPresetApply(preset, 'sync', mkScan([rogue]), { agentFilter: ['cursor'] });
    expect(plan.managedAgents).toEqual([]);
    expect(plan.removals).toEqual([]);
    expect(plan.adds).toEqual([]);
  });

  it('nested skills are untouched by sync', () => {
    const nested = mkSkill('wanted', { alias: 'apps/web:wanted', containerRel: 'apps/web' });
    const plan = planPresetApply(preset, 'sync', mkScan([nested]));
    expect(plan.untouched.some((u) => u.skill === 'apps/web:wanted')).toBe(true);
    expect(plan.removals).toEqual([]);
  });
});

describe('gateUpdates', () => {
  const findings: DoctorFinding[] = [
    {
      type: 'diverged',
      severity: 'error',
      skill: 'risky',
      evidence: 'locally modified AND upstream has changed',
    },
    { type: 'outdated', severity: 'warning', skill: 'fine', evidence: 'upstream changed' },
  ];

  it('blocks skills with clobber risk, passes clean outdated ones', () => {
    const gates = gateUpdates(['risky', 'fine'], findings);
    expect(gates.find((g) => g.skill === 'risky')!.safe).toBe(false);
    expect(gates.find((g) => g.skill === 'fine')!.safe).toBe(true);
  });
});
