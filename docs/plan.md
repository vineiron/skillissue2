# skillissue2 — Build Plan to v1

Status: active as of 2026-07-16. Grounded in [decisions.md](decisions.md) (D1–D21) and the locked [architecture.md](architecture.md). Phases are sequential; each has an exit criterion. No dates — this is a solo-paced OSS project; sizes are rough (S/M/L).

## Phase 0 — De-risk spikes (before feature code) · M

The §8 verification tasks that could invalidate design choices go first:

1. **Windows `npx skills` spawn+stream spike** (§8.8) — Electron main process: spawn via `child_process` (cross-spawn / `shell:true` for the `.cmd` shim, CVE-2024-27980-aware), stream stdout/stderr line events to the renderer, kill/timeout watchdog, login-shell Node ≥18 probe. Must pass on real Windows, not just macOS.
2. **`computedHash` golden tests** (§8.1) — extract the exact hashing recipe from vercel-labs/skills source; reproduce a real lockfile `computedHash` from a real install. The doctor's tier-4 baseline depends on it.
3. **Release pipeline skeleton** (§8.7) — electron-builder vs Forge decided here (builder favored for update tooling maturity; note its volunteer-maintained risk, Forge is the fallback). Unsigned macOS build **with ad-hoc codesign step** (`codesign --sign -`) + Windows NSIS, uploaded to a draft GitHub Release from CI, plus the "new release available → GitHub Releases" prompt (no in-place auto-update while unsigned, per D14 reality check).
4. **`gh skill` provenance check** (§8.2) — install a skill with `gh skill` on a scratch machine/dir; document where it lands and what provenance it records; extend the provenance layer design if needed.

**Exit:** all four spikes documented in `.plans/` with go/no-go notes; any architecture deltas logged in decisions.md.

## Phase 1 — Scaffold · S

- Repo layout per architecture §7: `core/` (pure TS, zero Electron/UI imports), `app/` (Electron main + preload + React/Vite renderer), `docs/`, `.plans/` (numbered design docs, t3code-style).
- pnpm workspaces + `catalog:`; TypeScript strict; ESM; vitest; boring mainstream lint/format.
- Hardened-Electron baseline (D21): contextIsolation, sandbox, contextBridge allowlist (no raw ipcRenderer), fuses (`runAsNode` off, asar integrity on).
- CI: narrow jobs (typecheck · test · lint) + **release-smoke** job dry-running the Phase-0 pipeline on every push (t3code lesson).
- Community files (D13): CONTRIBUTING.md (blunt-but-welcoming, screenshots-for-UI-changes rule), CODE_OF_CONDUCT.md, SECURITY.md, AGENTS.md (task gates: typecheck+test+lint must pass; package boundary map).

**Exit:** `pnpm dev` opens the hardened empty shell on macOS + Windows; CI green; release-smoke passes.

## Phase 2 — Core engines (headless, test-first) · L

Build order follows the dependency chain, all in `core/` with fixtures (real skill folders + real lockfiles as golden files):

1. **Lockfile readers** (defensive: `skills-lock.json` v1, `~/.agents/.skill-lock.json` v3, unknown-version fallback).
2. **Scanner** — agent-dir enumeration, monorepo walk with directory-qualified aliases, strict frontmatter parsing, placement resolution (direct/symlink/copy).
3. **Sidecar store + baseline recorder** — schema-versioned JSON, atomic writes, reconciliation rules (§3.2: lock-hash-as-change-token, re-baseline on external updates).
4. **Doctor** — all D3 checks incl. copy-placement baselines, staleness (GitHub Trees API + ETag caching + rate-limit degradation), three-valued diverged, collision/shadowing with precedence disclosure.
5. **Mutator** — wrap pinned `skills` CLI (Phase-0 spawn pattern), post-mutation rescan + verify, baseline refresh, CLI-version canary test (§8.6).
6. **Planner** — add/remove/update plans, preset merge/sync with agent-scoped removal (§3.4), per-item execution reports.

**Exit:** headless integration test — scan a fixture fleet → doctor findings match expected snapshot; mutator round-trip (add → verify → remove) against a temp project using the real CLI.

## Phase 3 — UI shell · L

Fleet dashboard (attention rollup, unknown ≠ clean) → project detail → global scope view → skill detail (three-way status, provenance, diff) → doctor views → ⌘K palette (cmdk) wired to the command registry → project registration (dir picker, WSL/UNC decline message, repo-root hint).

**Exit:** all six §4 flows work end-to-end on macOS + Windows against a real multi-project setup (dogfood: the maintainer's own machine).

## Phase 4 — Presets + polish · M

Preset CRUD; apply flow with per-project, per-agent preview and merge/sync toggle; per-item reports; onboarding (Node probe, GitHub-token nudge for fleet-scale staleness); empty states and error surfaces; app icon/name pass (needs O9).

**Exit:** preset applied to 3+ projects in one flow with correct previews and honest per-item results.

## Phase 5 — v0.1 release · S

Unsigned (ad-hoc-signed on macOS) builds for macOS arm64+x64 and Windows x64 via the Phase-0 pipeline; GitHub Release with auto-generated notes; update-prompt verified against a real prior release; README with screenshots; announce.

**Exit:** a stranger can download, run (documented Gatekeeper/SmartScreen steps), register projects, and get honest doctor results.

## Post-v1 backlog (ordered)

1. **Code signing** (Apple $99/yr + Azure Trusted Signing ~$10/mo) — earlier than originally planned per D14 reality check; unlocks real in-place auto-update.
2. GitLab clone+hash staleness (closes the deliberate v1 regression vs the CLI).
3. WSL-hosted projects (`wsl.exe -e` mutation path, §8.5).
4. File watching (chokidar bounded-depth or @parcel/watcher) → live doctor.
5. Linux builds (D1).
6. Registry search/browse (D18 revisit) · shareable preset files (D4 revisit) · brew/winget (D16) · nightly channel (D15) — each on demand.
