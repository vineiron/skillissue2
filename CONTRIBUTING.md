# Contributing to skillissue2

Contributions are welcome from day one. Here's how to make review fast.

## Dev setup

```
pnpm install
pnpm dev        # opens the Electron shell with hot reload
pnpm typecheck && pnpm test && pnpm lint   # must pass before any PR
```

Node ≥20 and pnpm ≥10 required. No other system dependencies — if `pnpm install && pnpm dev` doesn't work on a clean machine, that's a bug; please file it.

## What gets merged quickly

- Small, focused bug/reliability/performance fixes with a test.
- Changes that respect the package boundaries in [AGENTS.md](AGENTS.md) (core stays headless, preload stays an allowlist).
- **UI changes must include before/after screenshots**; interaction/motion changes a short video.

## What needs an issue first

- New features, new dependencies, anything touching `docs/architecture.md` (it's locked — changes need a decision-log entry in `docs/decisions.md`).
- Large refactors or opinionated rewrites — please talk first so nobody wastes work.

## Ground rules for behavior-critical code

The doctor and mutator have verified, spike-backed behavior contracts (see `.plans/`). If your change touches hashing, lockfile reading, or CLI wrapping, run the relevant spike suite (`node spikes/spawn-stream/test.mjs`) and say so in the PR.

## Conduct & security

See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).
