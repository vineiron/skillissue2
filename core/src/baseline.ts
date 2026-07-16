// Baseline recorder (§3.1/§3.2): the ONLY writer of sidecar baselines during
// scans. Implements the reconciliation rule that lets skillissue2 coexist with
// direct `npx skills` usage — the adversarial review's blocker fix:
// lock hashes are opaque change tokens; a token change means "another tool
// updated this skill", which silently re-baselines instead of accusing the
// user of local edits.
import type { ScannedSkill } from './scanner.js';
import type { BaselineEntry, BaselinesFile } from './sidecar.js';
import { skillKey } from './sidecar.js';

export type BaselineEvent =
  'kept' | 'rebaselined-external-update' | 'adopted-confirmed-lock' | 'adopted-snapshot';

export interface ReconcileResult {
  events: Record<string, BaselineEvent>;
  changed: boolean;
}

export function reconcileBaselines(
  scopeRoot: string,
  skills: ScannedSkill[],
  baselines: BaselinesFile,
  now: () => Date = () => new Date(),
): ReconcileResult {
  const events: Record<string, BaselineEvent> = {};
  let changed = false;

  for (const skill of skills) {
    const key = skillKey(scopeRoot, skill);
    const token = skill.provenance?.token ?? null;
    const existing = baselines.entries[key];

    if (existing) {
      if (token !== existing.observedLockToken) {
        // Another tool re-installed/updated this skill since we baselined.
        // Re-baseline silently — no "locally modified" accusation.
        // (Documented limitation: a manual edit made in the same window as an
        // external update is masked by this re-baseline.)
        baselines.entries[key] = entryFrom(skill, token, 'external-update', now);
        events[key] = 'rebaselined-external-update';
        changed = true;
      } else {
        // Baseline stands. First sight of a NEW copy placement adopts its
        // current hash (honest limitation, same as baseline-unknown).
        for (const [agent, hash] of Object.entries(skill.copyHashes)) {
          if (existing.placementHashes[agent] === undefined) {
            existing.placementHashes[agent] = hash;
            changed = true;
          }
        }
        events[key] = 'kept';
      }
      continue;
    }

    // No baseline yet. Match-or-inconclusive (§3.2 rule 4, spike #2):
    // only a lock hash that EQUALS our disk hash proves a clean disk-path
    // install; any mismatch is inconclusive (blob installs store opaque
    // server hashes) — never evidence of modification.
    if (token !== null && skill.provenance?.lock === 'project' && token === skill.contentHash) {
      baselines.entries[key] = entryFrom(skill, token, 'confirmed-lock', now);
      events[key] = 'adopted-confirmed-lock';
    } else {
      baselines.entries[key] = entryFrom(skill, token, 'snapshot', now);
      events[key] = 'adopted-snapshot';
    }
    changed = true;
  }

  return { events, changed };
}

function entryFrom(
  skill: ScannedSkill,
  token: string | null,
  origin: BaselineEntry['origin'],
  now: () => Date,
): BaselineEntry {
  return {
    baselineHash: skill.contentHash,
    observedLockToken: token,
    placementHashes: { ...skill.copyHashes },
    recordedAt: now().toISOString(),
    origin,
  };
}
