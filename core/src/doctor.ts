// Doctor (§3.2): a pure function of (scans, baselines, baseline events,
// optional upstream statuses) → findings. Writes NOTHING, ever. Honesty rules:
// unknown ≠ clean; a lock-hash mismatch alone is never "locally modified";
// exit codes and lockfiles are hints, disk is truth.
import { PRECEDENCE_NOTES } from './agents.js';
import type { BaselineEvent } from './baseline.js';
import type { DoctorFinding } from './model.js';
import type { GlobalScan, ProjectScan, ScannedSkill } from './scanner.js';
import type { BaselinesFile } from './sidecar.js';
import { skillKey } from './sidecar.js';

export type UpstreamStatus =
  | { status: 'current' }
  | { status: 'outdated'; detail?: string }
  | { status: 'unchecked-this-pass'; detail?: string };

export interface DoctorInput {
  projects: ProjectScan[];
  global?: GlobalScan;
  baselines: BaselinesFile;
  events: Record<string, BaselineEvent>;
  /** skillKey → upstream check result, produced by the staleness engine. */
  upstream?: Record<string, UpstreamStatus>;
}

export function runDoctor(input: DoctorInput): DoctorFinding[] {
  const findings: DoctorFinding[] = [];

  const scopes: Array<{ scopeRoot: string; project?: string; skills: ScannedSkill[] }> = [
    ...input.projects.map((p) => ({ scopeRoot: p.root, project: p.root, skills: p.skills })),
    ...(input.global ? [{ scopeRoot: 'global', skills: input.global.skills }] : []),
  ];

  for (const scope of scopes) {
    for (const skill of scope.skills) {
      checkIntegrity(skill, scope.project, findings);
      checkModification(skill, scope.scopeRoot, scope.project, input, findings);
      checkStaleness(skill, scope.scopeRoot, scope.project, input, findings);
    }
  }

  for (const p of input.projects) {
    for (const bl of p.brokenLinks) {
      findings.push({
        type: 'broken-link',
        severity: 'error',
        project: p.root,
        skill: bl.path.split(/[\\/]/).pop() ?? bl.path,
        agent: bl.agent,
        evidence: `symlink ${bl.path} does not resolve (${bl.target})`,
        suggestedAction: 'remove the dangling link or reinstall the skill',
      });
    }
    for (const name of p.orphanedLockEntries) {
      findings.push({
        type: 'orphaned-lock-entry',
        severity: 'warning',
        project: p.root,
        skill: name,
        evidence: `skills-lock.json lists "${name}" but no such skill exists on disk (verified CLI behavior: remove leaves stale entries)`,
        suggestedAction: 'reinstall the skill or clean the lock entry via the CLI',
      });
    }
  }
  if (input.global) {
    for (const bl of input.global.brokenLinks) {
      findings.push({
        type: 'broken-link',
        severity: 'error',
        skill: bl.path.split(/[\\/]/).pop() ?? bl.path,
        agent: bl.agent,
        evidence: `symlink ${bl.path} does not resolve (${bl.target})`,
        suggestedAction: 'remove the dangling link or reinstall the skill',
      });
    }
    for (const name of input.global.orphanedLockEntries) {
      findings.push({
        type: 'orphaned-lock-entry',
        severity: 'warning',
        skill: name,
        evidence: `global .skill-lock.json lists "${name}" but no such skill exists on disk`,
        suggestedAction: 'reinstall the skill or clean the lock entry via the CLI',
      });
    }
  }

  checkCollisions(input, findings);
  return findings;
}

function checkIntegrity(
  skill: ScannedSkill,
  project: string | undefined,
  findings: DoctorFinding[],
): void {
  const base = { project, skill: skill.alias ?? skill.name };

  if (!skill.hasSkillMd) {
    findings.push({
      ...base,
      type: 'broken-frontmatter',
      severity: 'error',
      evidence: `${skill.canonicalPath} has no SKILL.md — agents will not load it`,
      suggestedAction: 'add a SKILL.md or remove the directory',
    });
    return;
  }
  for (const issue of skill.skillMd?.issues ?? []) {
    const hard =
      issue.code === 'no-frontmatter' ||
      issue.code === 'yaml-error' ||
      issue.code === 'not-a-map' ||
      issue.code === 'missing-name' ||
      issue.code === 'missing-description';
    findings.push({
      ...base,
      type: 'broken-frontmatter',
      severity: hard ? 'error' : 'warning',
      evidence: `${issue.message} (agents fail silently on this: the skill loads but can never auto-trigger)`,
      suggestedAction: 'fix the SKILL.md frontmatter',
    });
  }
  if (skill.nameDirMismatch) {
    findings.push({
      ...base,
      type: 'name-dir-mismatch',
      severity: 'warning',
      evidence: `frontmatter name "${skill.skillMd?.name}" ≠ directory name "${skill.name}" (spec requires exact match)`,
      suggestedAction: 'rename the directory or the frontmatter name to match',
    });
  }
  if (skill.missingRefs.length > 0) {
    findings.push({
      ...base,
      type: 'missing-referenced-file',
      severity: 'warning',
      evidence: `SKILL.md references files that do not exist: ${skill.missingRefs.join(', ')}`,
      suggestedAction: 'restore the missing files or fix the links',
    });
  }
}

function checkModification(
  skill: ScannedSkill,
  scopeRoot: string,
  project: string | undefined,
  input: DoctorInput,
  findings: DoctorFinding[],
): void {
  const key = skillKey(scopeRoot, skill);
  const base = { project, skill: skill.alias ?? skill.name };
  const event = input.events[key];
  const baseline = input.baselines.entries[key];
  const up = input.upstream?.[key];

  // Copy-vs-canonical drift is real regardless of how the baseline was
  // established (copies never propagate automatically — verified competitor
  // failure mode). Placement-baseline EDIT detection only makes sense when the
  // baseline survived this pass.
  const copyDriftChecks = (detectEdits: boolean) => {
    for (const [agent, hash] of Object.entries(skill.copyHashes)) {
      const placementBaseline = baseline?.placementHashes[agent];
      if (detectEdits && placementBaseline !== undefined && hash !== placementBaseline) {
        findings.push({
          ...base,
          agent,
          type: 'locally-modified',
          severity: 'warning',
          evidence: `the real-copy placement for ${agent} differs from its install baseline — updates that re-copy canonical would destroy this edit`,
          suggestedAction: 'review the copy diff before any update',
        });
      } else if (hash !== skill.contentHash) {
        findings.push({
          ...base,
          agent,
          type: 'copy-drift',
          severity: 'warning',
          evidence: `the ${agent} copy is out of sync with the canonical folder (copies do not propagate automatically)`,
          suggestedAction: 're-sync the copy from canonical',
        });
      }
    }
  };

  if (event === 'rebaselined-external-update') {
    // Another tool updated canonical — not a user edit; but a copy left
    // behind by that update is now drifting.
    copyDriftChecks(false);
    return;
  }
  if (event === 'adopted-snapshot') {
    findings.push({
      ...base,
      type: 'baseline-unknown',
      severity: 'info',
      evidence:
        'first sight of this skill with no verifiable install baseline (blob installs store an opaque server hash) — current state snapshotted; edits from before now are undetectable',
    });
    copyDriftChecks(false);
    return;
  }
  if (!baseline) return;

  const modified = skill.contentHash !== baseline.baselineHash;
  if (modified) {
    if (up?.status === 'outdated') {
      findings.push({
        ...base,
        type: 'diverged',
        severity: 'error',
        evidence:
          'locally modified AND upstream has changed — updating would clobber your edits; review the diff first',
        suggestedAction: 'review diff, then update or keep local version',
      });
    } else if (up?.status === 'current') {
      findings.push({
        ...base,
        type: 'locally-modified',
        severity: 'info',
        evidence:
          'files differ from the install baseline; upstream unchanged (safe local customization)',
      });
    } else {
      findings.push({
        ...base,
        type: 'locally-modified',
        severity: 'warning',
        evidence:
          'files differ from the install baseline and upstream status is unknown — cannot tell whether an update would be safe, pointless, or destructive',
      });
    }
  }

  // Copy placements are inside the safety net (§3.2): an edited copy is a
  // local modification; a copy out of sync with canonical is copy-drift.
  copyDriftChecks(true);
}

function checkStaleness(
  skill: ScannedSkill,
  scopeRoot: string,
  project: string | undefined,
  input: DoctorInput,
  findings: DoctorFinding[],
): void {
  const key = skillKey(scopeRoot, skill);
  const base = { project, skill: skill.alias ?? skill.name };
  const up = input.upstream?.[key];

  if (up?.status === 'outdated') {
    const modified =
      input.baselines.entries[key] &&
      skill.contentHash !== input.baselines.entries[key]!.baselineHash;
    if (!modified) {
      findings.push({
        ...base,
        type: 'outdated',
        severity: 'warning',
        evidence: up.detail ?? 'upstream source has changed since install',
        suggestedAction: 'review the update diff, then update',
      });
    } // modified+outdated already reported as diverged
    return;
  }
  if (up?.status === 'unchecked-this-pass') {
    findings.push({
      ...base,
      type: 'unchecked-this-pass',
      severity: 'info',
      evidence: up.detail ?? 'staleness not checked this pass (rate limit/offline) — will retry',
    });
    return;
  }
  if (up?.status === 'current') return;

  // No upstream data at all: unknown is a visible state, never silent (§6).
  const why = !skill.provenance
    ? 'no install provenance (hand-installed or unknown installer)'
    : `source type "${String(skill.provenance.entry['sourceType'] ?? 'unknown')}" not checkable this pass`;
  findings.push({
    ...base,
    type: 'staleness-unknown',
    severity: 'info',
    evidence: `cannot determine if upstream changed: ${why}`,
  });
}

function checkCollisions(input: DoctorInput, findings: DoctorFinding[]): void {
  if (!input.global) return;
  const globalNames = new Map(input.global.skills.map((s) => [s.name, s]));
  for (const p of input.projects) {
    for (const skill of p.skills) {
      if (skill.alias) continue; // nested skills are legitimately directory-qualified
      const g = globalNames.get(skill.name);
      if (!g) continue;
      const identical = g.contentHash === skill.contentHash;
      const notes = Object.entries(PRECEDENCE_NOTES)
        .map(([agent, note]) => `${agent}: ${note}`)
        .join('; ');
      findings.push({
        type: 'duplicate-shadowed',
        severity: identical ? 'info' : 'warning',
        project: p.root,
        skill: skill.name,
        evidence:
          `"${skill.name}" exists in both global and project scope` +
          (identical ? ' (identical content)' : ' (different content!)') +
          `. Known precedence — ${notes}. For other agents precedence is undocumented: verify manually.`,
        suggestedAction: identical
          ? 'consider removing one copy'
          : 'diff the two versions before removing either',
      });
    }
  }
}
