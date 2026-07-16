# AGENTS.md — working on skillissue2

## Task-completion gates

A change is not done until all of these pass from the repo root:

```
pnpm typecheck
pnpm test
pnpm lint
```

## Priorities (in order)

1. **Honesty** — the doctor never guesses. Unknown is a first-class state (`staleness-unknown`, `baseline-unknown`); never conflate it with clean. Exit codes from wrapped CLIs are hints; disk is truth.
2. **Write discipline** — only the Mutator writes to skill directories, only behind a previewed plan. The Doctor never writes anything. Nobody writes to the `skills` CLI's lockfiles.
3. **Predictable under failure** — rate limits, missing lockfiles, and broken YAML degrade to visible, honest states, never crashes or silent gaps.

## Package boundaries

- `core/` — headless engines (scanner, doctor, mutator, planner). **Zero imports of Electron, React, or anything in `app/`.** Must run under plain vitest.
- `app/` — Electron shell. `src/main` (privileged, uses core), `src/preload` (the only bridge; explicit contextBridge allowlist, never raw ipcRenderer), `src/renderer` (sandboxed React UI; talks to main only through `window.skillissue2`).
- `spikes/` — throwaway verification code; excluded from lint; never imported by core or app.
- `docs/` — `decisions.md` is the decision log (D1–D22 so far); `architecture.md` is locked and binding; changes to either require a log entry.
- `.plans/` — numbered design/spike notes, one per significant change.

## Conventions

- Read `docs/architecture.md` before touching core engine code; read the relevant `.plans/` notes before redoing any spike-verified work (invocation mechanism, hash recipes, remove quirks are all already settled there).
- The wrapped `skills` CLI version is pinned (`skills@1.5.18`); bumping it requires re-running the spike suites (`spikes/`).
- Boring tooling by default; no new dependencies without a reason a reviewer can read.
