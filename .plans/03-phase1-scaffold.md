# Phase 1 — Scaffold (plan.md)

Date: 2026-07-16 · Status: landed (packaging smoke validated locally + in CI's release-smoke job)

## Shape

pnpm workspace (`pnpm-workspace.yaml`, catalog for shared versions, `onlyBuiltDependencies` allowlisting just electron+esbuild):

- **`core/`** — `@skillissue2/core`, pure TS, zero Electron/UI imports (boundary documented in AGENTS.md). Seeded with the architecture §2 domain types (incl. the `orphaned-lock-entry` finding type spike #1 discovered) + vitest.
- **`app/`** — `@skillissue2/app`, electron-vite 5 (main/preload/renderer), React 19 + cmdk palette already wired to ⌘K/Ctrl+K.
- Root: eslint 9 flat config + typescript-eslint, prettier, tsconfig.base (strict, bundler resolution).

## Tooling decisions (Phase 0.3 follow-through)

- **electron-builder over Forge** — its updater tooling maturity wins for D16; Forge remains the fallback if maintenance degrades (noted risk from the deep-dive).
- **Fuses set in `electron-builder.yml`** (D21): runAsNode off, NODE_OPTIONS off, CLI inspect off, onlyLoadAppFromAsar + asar integrity on.
- **Unsigned-first packaging** (D14): no identity configured; electron-builder ad-hoc signs macOS automatically (required on Apple Silicon, §8.7). Windows NSIS unsigned.
- **Hardened Electron baseline**: sandbox + contextIsolation on, nodeIntegration off, preload exposes an explicit `window.skillissue2` function surface (never raw ipcRenderer), window.open denied, will-navigate blocked, single-instance lock, CSP meta in index.html.
- Versions: electron 43, vite 8, vitest 4, TS pinned to 5.9 (TS 7 = the new Go compiler, too fresh for typescript-eslint), eslint 9 (v10 same reason).

## CI (`.github/workflows/ci.yml`)

- `check` (ubuntu): typecheck → lint → test.
- `release-smoke` (macos + windows matrix): full `electron-vite build && electron-builder --publish never` on every push — release breakage surfaces before any tag (t3code lesson).

## Exit criterion status

- `pnpm typecheck` / `pnpm lint` / `pnpm test` — green locally.
- ✅ `pnpm dev` verified on the maintainer's machine (2026-07-16): shell opens, version line renders (renderer → preload bridge → main → core round-trip), ⌘K palette works.
- Packaging smoke: local macOS dmg build + CI matrix on push.

## Post-scaffold fixes worth remembering (both silent-failure modes)

1. **Sandboxed preloads must be CJS** — ESM package type made electron-vite emit `.mjs`; the sandboxed renderer refuses it without any error. Forced `format: 'cjs'`, `entryFileNames: '[name].cjs'`.
2. **`external: ['electron']` must be explicit** once a custom rollup output config exists — otherwise the bundler inlines the npm `electron` package (the binary-path shim) and `contextBridge` is undefined while the preload "loads fine".
3. The renderer now shows a visible "preload bridge missing" alert instead of a blank window if either ever regresses.
4. Debugging note: the app's own single-instance lock makes stale dev instances swallow new launches silently — kill the old `pnpm dev` first.

## Deferred within Phase 1

- "New release available" prompt → Phase 5 (needs releases to exist).
- Draft-GitHub-Release upload from CI → when the first tag approaches; `--publish never` keeps CI token-free until then.
