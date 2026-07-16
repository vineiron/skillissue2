// Planner (§3.4): turns intents into previewable plans. Everything destructive
// goes plan → preview → confirm → execute → report (D5/D8). Preset sync
// semantics are precisely scoped: only agents the preset actually manages can
// lose placements; canonical folders are never deleted by sync (v1 safety —
// they're shared by every universal agent).
import { LINK_AGENTS } from './agents.js';
import type { DoctorFinding } from './model.js';
import type { ProjectScan } from './scanner.js';

export interface PresetItem {
  source: string;
  skill: string;
  agents: string[];
  ref?: string;
}

export interface Preset {
  name: string;
  description?: string;
  items: PresetItem[];
}

export type ApplyMode = 'merge' | 'sync';

export interface PlannedAdd {
  skill: string;
  source: string;
  agents: string[];
}

export interface PlannedRemoval {
  skill: string;
  agent: string;
  placementPath: string;
}

export interface UntouchedNote {
  skill: string;
  reason: string;
}

export interface PresetPlan {
  preset: string;
  mode: ApplyMode;
  projectRoot: string;
  /** A: the agent set this apply manages (union of item agents ∩ filter). */
  managedAgents: string[];
  adds: PlannedAdd[];
  removals: PlannedRemoval[];
  untouched: UntouchedNote[];
  warnings: string[];
}

const LINK_AGENT_IDS = new Set(LINK_AGENTS.map((a) => a.id));

export function planPresetApply(
  preset: Preset,
  mode: ApplyMode,
  scan: ProjectScan,
  opts: { agentFilter?: string[] } = {},
): PresetPlan {
  const filter = opts.agentFilter ? new Set(opts.agentFilter) : null;
  const managed = new Set<string>();
  for (const item of preset.items) {
    for (const a of item.agents) if (!filter || filter.has(a)) managed.add(a);
  }

  const plan: PresetPlan = {
    preset: preset.name,
    mode,
    projectRoot: scan.root,
    managedAgents: [...managed].sort(),
    adds: [],
    removals: [],
    untouched: [],
    warnings: [],
  };

  const rootSkills = scan.skills.filter((s) => !s.alias);
  const byName = new Map(rootSkills.map((s) => [s.name, s]));

  // Adds: item skills missing entirely, or present but missing link-agent placements.
  for (const item of preset.items) {
    const agents = item.agents.filter((a) => !filter || filter.has(a));
    if (agents.length === 0) {
      plan.untouched.push({
        skill: item.skill,
        reason: 'all of this item’s agents were excluded by the apply-time agent filter',
      });
      continue;
    }
    const existing = byName.get(item.skill);
    if (!existing) {
      plan.adds.push({ skill: item.skill, source: item.source, agents });
      continue;
    }
    const missingAgents = agents.filter(
      (a) => LINK_AGENT_IDS.has(a) && !existing.placements.some((pl) => pl.agent === a),
    );
    if (missingAgents.length > 0) {
      plan.adds.push({ skill: item.skill, source: item.source, agents: missingAgents });
    } else {
      plan.untouched.push({ skill: item.skill, reason: 'already installed for all target agents' });
    }
  }

  if (mode === 'sync') {
    const wanted = new Map<string, Set<string>>(); // skill → agents the preset wants it for
    for (const item of preset.items) {
      if (!wanted.has(item.skill)) wanted.set(item.skill, new Set());
      for (const a of item.agents) wanted.get(item.skill)!.add(a);
    }

    for (const skill of rootSkills) {
      const wantedAgents = wanted.get(skill.name);
      // Placements for managed agents that the preset does not want → remove.
      for (const pl of skill.placements) {
        if (!managed.has(pl.agent)) continue; // outside A: never touched
        if (wantedAgents?.has(pl.agent)) continue;
        plan.removals.push({ skill: skill.name, agent: pl.agent, placementPath: pl.path });
      }
      // Canonical folders are shared by universal agents — sync never deletes
      // them (v1 safety rule; the CLI's own remove is similarly conservative).
      if (!wantedAgents && skill.placements.every((pl) => !managed.has(pl.agent))) {
        plan.untouched.push({
          skill: skill.name,
          reason: 'no placements for managed agents — outside this preset’s scope',
        });
      } else if (!wantedAgents) {
        plan.warnings.push(
          `"${skill.name}": placements for managed agents will be removed, but the canonical folder is kept (shared by universal agents; delete it explicitly if intended)`,
        );
      }
    }

    for (const nested of scan.skills.filter((s) => s.alias)) {
      plan.untouched.push({
        skill: nested.alias!,
        reason: 'nested (monorepo) skills are not managed by presets in v1',
      });
    }
  }

  return plan;
}

export interface UpdateGate {
  skill: string;
  safe: boolean;
  reasons: string[];
}

/**
 * Review-then-update gate (D8/§3.4): updates touching skills with local
 * modifications, unknown upstream, or modified copies need explicit review.
 */
export function gateUpdates(skillNames: string[], findings: DoctorFinding[]): UpdateGate[] {
  return skillNames.map((skill) => {
    const reasons = findings
      .filter(
        (f) =>
          f.skill === skill &&
          (f.type === 'diverged' || f.type === 'locally-modified' || f.type === 'copy-drift'),
      )
      .map((f) => `${f.type}: ${f.evidence}`);
    return { skill, safe: reasons.length === 0, reasons };
  });
}
