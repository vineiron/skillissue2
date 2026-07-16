# Spike #1 — `skills` CLI spawn/stream harness (plan.md Phase 0.1)

Date: 2026-07-16 · CLI pinned: `skills@1.5.18` · Status: **GO — validated on real Windows via CI**

## Goal

Prove the Mutator's foundation: spawn the `skills` CLI from a Node (Electron-main-equivalent) process, stream its output line-by-line, kill it reliably, on both macOS and Windows (D1) — including the `.cmd`-shim / CVE-2024-27980 minefield the research flagged.

## Result

All 14 checks pass on macOS locally **and on `windows-latest` + `macos-latest` in CI** (`.github/workflows/spike-spawn-stream.yml`, badge green on the validating run). Harness: `spikes/spawn-stream/harness.mjs`.

## Invocation strategy verdict → shapes the Mutator (§3.3)

| Strategy | Per-call latency (`list --json`, macOS) | Shell needed on Windows | Dynamic-args safety |
|---|---|---|---|
| A: `npx -y skills@1.5.18` | ~730ms | **yes** (`shell:true`, quoting risk) | poor |
| B: one-time `npm install --prefix <appdata> skills@1.5.18`, then spawn `node <prefix>/node_modules/skills/bin/cli.mjs` | **~74ms** (10×) | **no** | argv-array safe |

**Chosen: Strategy B.** No shell anywhere (arbitrary skill names/URLs pass as argv), ~10× faster per call, version pinned by construction (satisfies §8.6's pin requirement), and the one-time prefix install (~15s cold in CI, ~0.3s warm locally) happens at app setup. `npx` remains the documented fallback if the prefix install is unavailable.

## Harness facts (all verified in CI)

- Line assembly handles `\n`, `\r\n`, and lone `\r` (spinner rewrites); a trailing partial line (no newline) is flushed on close — the failure mode Tauri's plugin has an open bug about simply doesn't exist here because we own the buffering.
- Watchdog: timeout → tree-kill (`taskkill /pid /t /f` on Windows; SIGTERM→SIGKILL elsewhere), `close` always resolves.
- The CLI detects agent/CI invocation and goes non-interactive on its own; `-y` belt-and-suspenders anyway. `DISABLE_TELEMETRY=1` set on every spawn.

## Upstream quirks confirmed (Mutator/doctor requirements, not surprises to fix)

1. ⚠ **CORRECTION (2026-07-16, incident .plans/06):** statements below about `remove -s`/`--all` were wrong — `remove` has NO `-s` flag (silently ignored; names are positional) and `--all` selects EVERY installed skill. Correct targeted removal: `remove <name> [-a agent] -y`.
2. **`remove -a <agent>` can be a total no-op that reports success** (exit 0, "Successfully removed 1 skill(s)", zero files deleted, lock entry intact). Cause, from `src/remove.ts`: the canonical folder is only deleted when no *other detected agent on the machine* is using it — and for universal-dir agents the "in use" check is satisfied by the canonical folder's own existence. On any dev machine with 2+ agents installed, single-agent removes never delete canonical content.
2. **`remove --all` deletes the files but leaves a stale `skills-lock.json` entry** pointing at nothing.
3. **The blob fast-path silently falls back to `git clone`** (observed live: the same `add` recorded the server `snapshotHash` in one run and the local disk hash in another) — reconfirming spike #2's rule that lock hashes are opaque tokens, never content proofs.

→ Consequences already reflected in architecture.md: the Mutator **verifies outcomes on disk after every operation** (§3.3) and the Scanner treats lock entries as hints, disk as truth (§3.1). An orphaned lock entry (lock says installed, disk says gone) is a legitimate doctor finding to add in Phase 2.

## Bonus field note

While watching CI we hit GitHub's anonymous API rate limit ourselves — the exact §6 scenario. The badge endpoint (`github.com/...badge.svg`) is rate-limit-free and fine for coarse status, but the doctor's staleness sweeps should assume the anonymous 60/h budget is *shared per IP* and can already be exhausted by other tooling.
