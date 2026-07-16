# Incident: targeted remove deleted every skill in the project

Date: 2026-07-16 · Severity: data loss (recoverable) · Dogfood finding #4

## What happened

The user removed ONE skill (`frontend-design`) from project `leveling0` via the
app. The CLI removed ALL SIX installed skills. The mutation report said
"verified on disk ✓" because verification only checked the *targeted* skill's
paths — which were indeed gone.

## Root cause (verified in src/remove.ts + src/cli.ts)

Our remove invocation was `remove -s <name> --all -y`, built on two wrong
beliefs from the spike-#1 research table:

1. **`remove` has no `-s` flag** (that's `add`-only). Unknown dash-flags are
   *silently dropped* by `parseRemoveOptions`, so `-s` vanished and the name
   was read positionally — masking the error.
2. **`--all` means "select EVERY installed skill"** (`selectedSkills =
   installedSkills`), not "all agents". All-agents is the *default* when `-a`
   is omitted (`targetAgents = Object.keys(agents)`), which also unlocks
   canonical-folder removal.

The spike test used `remove -s X --all` on a **single-skill fixture**, so
removing "all" was indistinguishable from removing "X" — the test passed for
the wrong reason.

## Why verification missed it

`expectGonePaths` proved the targeted skill was gone; nothing asserted the
*other* skills survived. Under-specified postcondition.

## Fixes (all landed with tests)

1. Correct invocation: `remove <name> [-a agent…] -y` — positional names,
   never `-s`, never `--all` (grep-able comment at the call site).
2. **`expectSurvivePaths` tripwire**: removes now verify every sibling skill
   still exists; a collateral removal reports `COLLATERAL REMOVAL` and
   verified=false. The fake-CLI test models the real `--all` footgun and
   proves both the fix and the tripwire.
3. Spike suite corrected to the positional form (CI-validated usage docs).
4. `.plans/02`'s flag table corrected (its `-s` claim for remove was wrong).

## Recovery

`skills-lock.json` still held all six entries (the stale-entry upstream bug,
for once, was the safety net) — sources recovered from it and skills
reinstalled with `-a claude-code` matching the prior placements.

## Lessons

- Never trust a flag table (even our own research doc) at a mutation call
  site — verify against parse code for DESTRUCTIVE operations specifically.
- Single-item fixtures can't catch selection-scope bugs; destructive-op tests
  need innocent bystanders in the fixture.
- Postconditions must assert what should NOT change, not just what should.
