# Phase 2 — Core engines (plan.md)

Date: 2026-07-16 · Status: engines complete (67 tests) · Commits: `12c64df` (read side), `8b473aa` (write side)

## What exists in `core/` now

Read side: `hash` (golden-anchored CLI recipe) · `frontmatter` (strict parse + referenced paths) · `lockfiles` (defensive v1/v3 readers, opaque tokens) · `agents` (link-agent table + precedence notes) · `scanner` (canonical/link/standalone skills, symlink/copy/direct placements, monorepo aliases, broken links, orphaned lock entries) · `sidecar` (versioned baselines store) · `baseline` (reconciliation) · `doctor` (pure findings function).

Write side: `spawn` (streaming harness) · `mutator` (pinned-CLI wrapper, disk-verified) · `staleness` (GitHub Trees + ETags) · `planner` (preset merge/sync + update gate). Plus an integration test running the full read pipeline over a real fixture.

## Design refinements made during implementation (beyond architecture.md)

1. **Staleness watermark model.** Project locks have no install-time tree anchor (`computedHash` is a content/opaque hash, not a tree SHA), so `outdated` for project-scope GitHub skills works on a **first-check watermark**: the first staleness pass records the upstream folder's tree SHA (reported honestly as staleness-unknown), and changes are detected from then on. Watermark keys include the lock token, so any external update naturally restarts the watermark. Global-lock skills use their `skillFolderHash` as a true install-time anchor. Truncated trees, missing folders, rate limits → `unchecked-this-pass` with specific detail strings.
2. **Sync never deletes canonical folders** (planner v1 safety rule): sync removals are placement-scoped to managed agents only; a canonical folder is shared by every universal agent, so it's kept with an explicit plan warning. Matches the CLI's own conservative remove semantics.
3. **Copy-drift checks survive re-baselining**: after an external update re-baselines a skill, a stale copy placement still gets its `copy-drift` finding (the test caught the doctor skipping this — exactly the competitor bug class where copies stop propagating).
4. **Hermetic mutator tests**: a fake CLI script reproduces the real CLI's verified behaviors — including the exit-0 no-op remove — so core's suite stays offline/fast; the real-CLI round-trip remains in `spikes/spawn-stream` (CI-validated on both OSes).
5. **macOS realpath gotcha**: symlink owner-matching must compare `realpath` on both sides (tmp/home dirs are often symlinks themselves — `/var` → `/private/var`); string comparison fabricates duplicate skills.

## Phase 2 exit criteria status

- ✅ Headless integration test: scan a fixture → doctor findings match the expected snapshot exactly (3 passes: first-sight, steady-state, post-edit).
- ✅ Mutator round-trip with the real CLI: covered by the spike suite in CI (windows + macos) rather than core's hermetic tests — deliberate split.

## Next: Phase 3 (UI shell) — wire the engines into the Electron main process behind allowlisted IPC, then the fleet dashboard → project detail → doctor views → palette command registry.
