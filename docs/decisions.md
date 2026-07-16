# skillissue2 — Decision Log

Every product/tech decision lives here. Format: **status · date · decision · rationale**.
Statuses: ✅ decided · 🔶 open (needs a call) · ⏸ deferred (intentionally postponed).

---

## Product

### D1 · ✅ 2026-07-16 · Platforms: macOS + Windows first, Linux later
Ship both macOS and Windows in v1; Linux follows. Rules out Mac-only stacks (SwiftUI) and puts real weight on the Windows story of the framework we pick.

### D2 · ✅ 2026-07-16 · Agent scope: universal
Manage skills for every agent the skills ecosystem supports (Claude Code, Cursor, Codex CLI, Gemini CLI, Copilot, opencode, Amp, …) — not Claude-only. Wrapping the `skills` CLI (see D9) makes multi-agent support nearly free.

### D3 · ✅ 2026-07-16 · Doctor checks all four categories
1. **Outdated vs upstream** — installed skill behind its registry/source version.
2. **Locally modified** — files on disk diverged from what was installed. *No existing tool does this* (verified by reading `vercel-labs/skills` source: it hashes upstream vs lockfile, never re-hashes disk — local edits are invisible and get silently clobbered on update). This is our doctor's differentiator.
3. **Broken/malformed** — invalid/missing frontmatter, missing SKILL.md, dangling file references. Note: Claude Code fails *silently* on malformed frontmatter (skill loads but never auto-triggers), so the doctor must actually parse and validate YAML.
4. **Duplicates/conflicts** — same skill in global + project scope, name collisions/shadowing (Claude Code precedence: enterprise > personal > project > bundled).

### D4 · ✅ 2026-07-16 · Presets: app-managed storage for v1
Presets live in the app's local storage. No shareable preset files in v1 (revisit later).

### D5 · ✅ 2026-07-16 · Preset apply: preview + choose per apply
Applying a preset always shows a diff preview ("will add X / will remove Y") and lets the user choose **merge** (additive) or **sync** (make project match preset exactly) each time.

### D6 · ✅ 2026-07-16 · Manage global (user-level) + project skills
Both scopes are first-class. The duplicate/conflict doctor check requires seeing both anyway.

### D7 · ✅ 2026-07-16 · Command palette: in-app only
Cmd/Ctrl+K inside the app (cmdk-style): jump to project, search skills, run actions. No global OS-level hotkey (avoids per-OS background-process complexity).

### D8 · ✅ 2026-07-16 · Update flow: review-then-update
Doctor/list shows what's outdated; user sees what changed (diff/summary) and confirms — per skill or "update all". No silent auto-updates: skills are prompt-code that changes agent behavior.

### D11 · ✅ 2026-07-16 · Positioning: fleet-first wedge *(was O1)*
Lead with the three verified competitive gaps: **projects as the primary object** ("7 of 23 projects need attention" rollup), a **read-only doctor that detects local edits** (nobody does this), and **diff-before-apply on every bulk operation**. Target: people juggling many repos. See [research/competitive-landscape.md](research/competitive-landscape.md).

### D12 · ✅ 2026-07-16 · The feature is called "Doctor" *(was O3)*
The collision (`skills-check doctor`, `asm doctor`) is with CLI subcommands, not GUI apps; "doctor" is the established metaphor (brew/flutter doctor) and what users will search for.

### D18 · ✅ 2026-07-16 · No registry search/browse in v1 *(was O11)*
No skills.sh-powered discovery UI for now. Adding a skill = paste/pick a source (GitHub shorthand/URL, local path). The palette searches *your* projects and installed skills, not the registry. Revisit post-v1.

## Tech

### D9 · ✅ 2026-07-16 · Integration: wrap the `skills` CLI, build our own doctor engine
Spawn `npx skills` (vercel-labs/skills) as a subprocess for add/remove/update/list — it already solved path conventions and source resolution for ~73 agents; reimplementing that is pure waste. The doctor engine (content hashing incl. local-modification detection, YAML validation, collision detection) is built in-app because upstream has no such logic.

**Refinements from the source deep-dive** (see [research/skills-cli.md](research/skills-cli.md)):
- The CLI is **CLI-only** — no library API exists (`package.json` has only `bin`), so subprocess wrapping is the only integration path. The "import as library" option is dead.
- **Never shell out to `skills check`** — it is a literal alias of `update` and immediately reinstalls anything outdated. Our doctor must be an independent, strictly read-only engine (recompute SHA-256 folder hashes + GitHub tree SHAs ourselves).
- **Read its lockfiles defensively** (`~/.agents/.skill-lock.json` v3, project `skills-lock.json` v1): undocumented formats that already breaking-changed once (v<3 files get wiped). Re-derive state from directory scans when lockfiles are absent/unknown.
- Model the install layout as **canonical store + per-agent links**: skills live once in `.agents/skills/<name>` (or `~/.agents/skills/`), other agents get symlinks (or copies with `--copy`, common on Windows). Link health is a doctor concern.
- ⚠️ Upstream license ambiguity: `package.json` says MIT but the repo has **no LICENSE file**. We wrap/interop — never copy its code — until that's resolved.

### D10 · ✅ 2026-07-16 · License: MIT
Ecosystem default (t3code, skills-manager, most of this space). Maximum adoption and contributor comfort.

### D19 · ✅ 2026-07-16 · Architecture & v1 scope locked
[architecture.md](architecture.md) v2 (post-adversarial-review) is binding: fleet-first product shape, domain model with canonical-store+placements, the five headless engines (Scanner / read-only Doctor with baseline reconciliation / Mutator / Planner / palette registry), v1 in/out list, and non-functional commitments. Changes require updating both the doc and this log.

### D17 · ✅ 2026-07-16 · State: CLI-authoritative lockfiles + our sidecar store *(was O10)*
Mutations go through `npx skills`, so the CLI keeps writing its own lockfiles (which stay valid for every other tool). We read them defensively and maintain a **sidecar store** for what they can't hold: the project registry, presets, install-time content-hash baselines (for local-mod detection), and scan caches. We never write to their lockfile files.

**Amendment (2026-07-16, dogfood finding #3):** one narrow exception — the CLI's `remove` verifiably leaves stale entries in `skills-lock.json` (.plans/02), which our own removes then triggered `orphaned-lock-entry` nagging about. After a **disk-verified** removal (and via an explicit "Clean stale lock entries" action for orphans left by direct CLI use), the app deletes exactly the orphaned keys, preserving the CLI's format (version-1 only; unknown versions never touched). Deleting keys the CLI forgot is cleanup of our own operation's side effects, not parallel state.

## Project ops

### D13 · ✅ 2026-07-16 · Contributions: open from day one *(was O4)*
CONTRIBUTING.md (blunt t3code-style "how to get merged", but welcoming), CODE_OF_CONDUCT.md, SECURITY.md — files added when the code scaffold lands (their content references build commands).

### D14 · ✅ 2026-07-16 · Code signing: unsigned first *(was O5)*
Dev builds via GitHub Releases. Add Apple notarization ($99/yr) + Windows signing (Azure Trusted Signing ~$10/mo) once there are real users.

**Reality check (2026-07-16 deep-dive, framework-neutral):** the original "right-click-open / SmartScreen click-through" mental model is stale. macOS Sequoia removed right-click-open (unsigned apps need System Settings → "Open Anyway" + password); Apple Silicon needs at least free **ad-hoc codesigning** in the build pipeline or the app reports "damaged"; Windows SmartScreen re-warns on **every** unsigned release (hash-keyed reputation) and Smart App Control on clean Win11 installs hard-blocks unsigned exes with no override. D14 stands, but the unsigned window should be short — budget for signing earlier than "once there are real users", and ship a "new release available → GitHub Releases" prompt instead of in-place auto-update while unsigned. See [research/tauri-vs-electron.md](research/tauri-vs-electron.md).

### D15 · ✅ 2026-07-16 · Release channels: stable only, for now *(was O7)*
Tag-driven releases only. Add a nightly channel later if early adopters ask — one CI workflow file (copy t3code's "skip if no new commits" cron guard then).

### D16 · ✅ 2026-07-16 · Distribution: GitHub Releases only at v1 *(was O8)*
Installers attached to releases + in-app auto-update. brew cask / winget / AUR once the app is stable enough that package-manager lag doesn't hurt.

---

### D20 · ✅ 2026-07-16 · Framework: Electron *(was O2)*
User call, following the adversarial deep-dive ([research/tauri-vs-electron.md](research/tauri-vs-electron.md)) that reversed the earlier Tauri lean. Deciding reasons: D9's wrap-`npx skills` core runs on Node's battle-tested `child_process` instead of Tauri's shell plugin (confirmed unresolved Windows bugs, closed not-planned; OpenCode migrated Tauri→Electron in 2026 over this exact workload); the headless core stays **one TypeScript package**; lowest contributor floor (D13); Tauri's unsigned-auto-update edge is unproven in practice and moot given our v1 link-out update prompt. Accepted costs, eyes open: 45–115MB installers, ~quarterly Electron version bumps, SmartScreen warnings until signing (see D14 reality check). Field candidates considered and rejected: Tauri 2 (right framework for a Rust-core app that doesn't wrap a Node CLI — our competitors' design, not ours), vercel-labs/native (immature, revisit at 1.0), Wails, SwiftUI, Flutter/Qt/MAUI — see [research/framework-options.md](research/framework-options.md).

### D21 · ✅ 2026-07-16 · UI stack: React + TypeScript + cmdk *(was O6)*
Renderer: React + TypeScript (Vite), palette via cmdk. Hardened-Electron baseline from day one: contextIsolation + sandbox + contextBridge allowlist + fuses. Styling library and electron-builder-vs-Forge picked at scaffold time (Phase 0/1 of [plan.md](plan.md)) — boring, mainstream choices by default.

### D22 · ✅ 2026-07-16 · Name: skillissue2 — repo and app display name *(was O9)*
The app displays as "skillissue2". A fresh 2026-07-16 search found no competing "skill issue"-branded product (a prior session's collision claim did not verify) — still run an npm/domain/trademark sweep before public launch. LICENSE copyright stays "skillissue2 contributors".

## Open / deferred

None — all decisions are closed as of 2026-07-16. New questions get logged here as they arise.
