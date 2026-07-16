# skillissue2 — Build Plan to v1

Status: active as of 2026-07-16. Grounded in [decisions.md](decisions.md) (D1–D21) and the locked [architecture.md](architecture.md). Phases are sequential; each has an exit criterion. No dates — this is a solo-paced OSS project; sizes are rough (S/M/L).

## Phase 0 — De-risk spikes (before feature code) · M · ✅ DONE 2026-07-16

The §8 verification tasks that could invalidate design choices went first:

1. ✅ **Windows `skills` CLI spawn+stream spike** (§8.8) — [.plans/02-spike-spawn-stream.md](../.plans/02-spike-spawn-stream.md), CI-validated on windows-latest + macos-latest. Verdict: pinned npm-prefix install + direct `node cli.mjs` spawn (no shell, ~10× faster than npx); exit codes lie — verify outcomes on disk.
2. ✅ **`computedHash` golden tests** (§8.1) — [.plans/01-spike-computed-hash.md](../.plans/01-spike-computed-hash.md). Recipe reproduced byte-exactly; blob installs store an opaque server hash → §3.2 rule 4 corrected to match-or-inconclusive.
3. ↪ **Release pipeline skeleton** (§8.7) — folded into Phase 1 (needs a minimal Electron shell to build). electron-builder vs Forge decided there; unsigned + ad-hoc codesign + draft GitHub Release + "new release available" prompt.
4. ✂ **`gh skill` provenance check** — **cut from Phase 0** (2026-07-16, user call): our app never invokes `gh skill`; this is read-side compatibility for users of a different installer, and the provenance layer already degrades honestly (unknown → staleness-unknown + snapshot baseline). Moved to the post-v1 backlog.

## Phase 1 — Scaffold · S

- Repo layout per architecture §7: `core/` (pure TS, zero Electron/UI imports), `app/` (Electron main + preload + React/Vite renderer), `docs/`, `.plans/` (numbered design docs, t3code-style).
- pnpm workspaces + `catalog:`; TypeScript strict; ESM; vitest; boring mainstream lint/format.
- Hardened-Electron baseline (D21): contextIsolation, sandbox, contextBridge allowlist (no raw ipcRenderer), fuses (`runAsNode` off, asar integrity on).
- CI: narrow jobs (typecheck · test · lint) + **release-smoke** job dry-running the Phase-0 pipeline on every push (t3code lesson).
- Community files (D13): CONTRIBUTING.md (blunt-but-welcoming, screenshots-for-UI-changes rule), CODE_OF_CONDUCT.md, SECURITY.md, AGENTS.md (task gates: typecheck+test+lint must pass; package boundary map).

**Exit:** `pnpm dev` opens the hardened empty shell on macOS + Windows; CI green; release-smoke passes.

## Phase 2 — Core engines (headless, test-first) · L · ✅ DONE 2026-07-16 ([.plans/04](../.plans/04-phase2-core-engines.md), 67 tests)

Build order follows the dependency chain, all in `core/` with fixtures (real skill folders + real lockfiles as golden files):

1. **Lockfile readers** (defensive: `skills-lock.json` v1, `~/.agents/.skill-lock.json` v3, unknown-version fallback).
2. **Scanner** — agent-dir enumeration, monorepo walk with directory-qualified aliases, strict frontmatter parsing, placement resolution (direct/symlink/copy).
3. **Sidecar store + baseline recorder** — schema-versioned JSON, atomic writes, reconciliation rules (§3.2: lock-hash-as-change-token, re-baseline on external updates).
4. **Doctor** — all D3 checks incl. copy-placement baselines, staleness (GitHub Trees API + ETag caching + rate-limit degradation), three-valued diverged, collision/shadowing with precedence disclosure.
5. **Mutator** — wrap pinned `skills` CLI (Phase-0 spawn pattern), post-mutation rescan + verify, baseline refresh, CLI-version canary test (§8.6).
6. **Planner** — add/remove/update plans, preset merge/sync with agent-scoped removal (§3.4), per-item execution reports.

**Exit:** headless integration test — scan a fixture fleet → doctor findings match expected snapshot; mutator round-trip (add → verify → remove) against a temp project using the real CLI.

## Phase 3 — UI shell · L · ✅ feature-complete 2026-07-16 (exit: macOS dogfood in progress; Windows interactive test pending)

Fleet dashboard (attention rollup, unknown ≠ clean) → project detail → global scope view → skill detail (three-way status, provenance, diff) → doctor views → ⌘K palette (cmdk) wired to the command registry → project registration (dir picker, WSL/UNC decline message, repo-root hint).

**Exit:** all six §4 flows work end-to-end on macOS + Windows against a real multi-project setup (dogfood: the maintainer's own machine).

## Phase 4 — Presets + polish · M · ✅ feature-complete 2026-07-16 (incl. bulk multi-project apply; onboarding/app-icon polish pending)

Preset CRUD; apply flow with per-project, per-agent preview and merge/sync toggle; per-item reports; onboarding (Node probe, GitHub-token nudge for fleet-scale staleness); empty states and error surfaces; app icon/name pass (needs O9).

**Exit:** preset applied to 3+ projects in one flow with correct previews and honest per-item results.

## Phase 5 — v0.1 release · S · 🔶 prepped 2026-07-16 (workflow + version + README + update prompt done; remaining: screenshots, push, tag v0.1.0)

Unsigned (ad-hoc-signed on macOS) builds for macOS arm64+x64 and Windows x64 via the Phase-0 pipeline; GitHub Release with auto-generated notes; update-prompt verified against a real prior release; README with screenshots; announce.

**Exit:** a stranger can download, run (documented Gatekeeper/SmartScreen steps), register projects, and get honest doctor results.

## Post-v1 backlog (ordered)

1. **Code signing** (Apple $99/yr + Azure Trusted Signing ~$10/mo) — earlier than originally planned per D14 reality check; unlocks real in-place auto-update.
2. GitLab clone+hash staleness (closes the deliberate v1 regression vs the CLI).
3. WSL-hosted projects (`wsl.exe -e` mutation path, §8.5).
4. File watching (chokidar bounded-depth or @parcel/watcher) → live doctor.
5. Linux builds (D1).
6. `gh skill` provenance reading (§8.2) — only if users show up with gh-installed skills wanting full doctor status; the pluggable provenance layer makes this a bolt-on.
7. Registry search/browse (D18 revisit) · shareable preset files (D4 revisit) · brew/winget (D16) · nightly channel (D15) — each on demand.
