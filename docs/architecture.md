# skillissue2 — Architecture & v1 Scope

Status: **LOCKED — 2026-07-16** (v2, post-adversarial-review; user-approved). Changes from here require a [decisions.md](decisions.md) entry. Framework-agnostic by design: everything here is specified behaviorally so the framework decision (O2) can be made against it, not baked into it. Grounded in decisions D1–D19 and `docs/research/*`.

> Revision note: v2 incorporates a 3-lens adversarial review (2026-07-16). Key changes: baseline reconciliation with external CLI usage (§3.2), git-tree-hash reconstruction cut from v1 (§3.2), copy placements covered by the modification safety net (§3.2), preset sync semantics defined (§3.4), monorepo scanning (§3.1), WSL stance (§3.3/§5), `staleness-unknown` as a first-class finding (§2), corrected upstream-CLI staleness claim (§3.2), rate-limit degraded mode (§6), second framework coupling flagged (§7), implementation-time verification tasks (§8).

---

## 1. Product shape (fleet-first, per D11)

Primary navigation is **Projects**, not agents or skills:

```
┌────────────────────────────────────────────────────────┐
│  Fleet dashboard          ← home screen                 │
│  "7 of 23 projects need attention" rollup;              │
│  per-project cards: skill count, doctor badge           │
│  (attention ≠ unknown: unchecked skills counted         │
│   separately from clean — no false-clean rollups)       │
├────────────────────────────────────────────────────────┤
│  Project detail          Global scope       Presets     │
│  skills by agent,        same view for      list/detail │
│  scope + link badges,    ~/.agents etc.     + apply     │
│  doctor findings                            flow        │
├────────────────────────────────────────────────────────┤
│  Skill detail: SKILL.md render · provenance ·           │
│  three-way status (baseline/disk/upstream) · diff view  │
├────────────────────────────────────────────────────────┤
│  Doctor: findings grouped by type and by project        │
├────────────────────────────────────────────────────────┤
│  ⌘K palette: projects, installed skills, actions (D7)   │
└────────────────────────────────────────────────────────┘
```

Everything destructive goes through the same gate: **plan → preview diff → confirm → execute → report** (D5, D8).

## 2. Domain model

- **Project** — a registered directory: path, repo root (see §3.1), detected agents, discovered skill installations, doctor findings. Registration is explicit (dir picker); no background full-disk scanning.
- **SkillInstallation** — one skill in one scope: canonical folder (`.agents/skills/<name>/` project-scope, `~/.agents/skills/<name>/` global-scope, or an agent-specific dir), a **directory-qualified alias** when nested in a monorepo subdir (e.g. `apps/web:deploy`, mirroring Claude Code), parsed frontmatter, **provenance** (source, sourceType, ref, upstream hash — from lockfiles when available; may be absent for hand-installed skills), and **placements**: per-agent records of kind `direct` (agent reads canonical dir), `symlink`, or `copy` (Windows `--copy` reality; copies are independently editable files and are covered by the modification safety net — §3.2).
- **Scope** — `project` | `global`. Both first-class (D6).
- **Preset** — app-managed (D4): name, description, items = list of skill sources, each with optional ref pin and **target agents**. Lives in the sidecar store.
- **DoctorFinding** — `{type, severity, project?, skill, agent?, evidence, suggestedAction}` where type ∈ outdated · **staleness-unknown** (first-class: non-GitHub source *or* no provenance at all — always emitted, never silent) · locally-modified (with an explicit `upstreamKnown: yes/no` facet — see Diverged, §3.2) · diverged · broken-frontmatter · name-dir-mismatch · missing-referenced-file · duplicate/shadowed · broken-link · copy-drift · baseline-unknown · unchecked-this-pass (rate-limit/offline degradation, §6).
- **Sidecar store** (D17) — app-data JSON files (schema-versioned, atomic temp+rename writes): `projects.json`, `presets.json`, `baselines.json`, `cache/` (upstream check results + ETags, with TTL). JSON over SQLite for v1: tiny data volume, human-debuggable, zero native deps to complicate O2.
  - A **baseline entry** is `{skillKey (scope + canonical path + name), baselineContentHash, placementHashes: {agentId → hash} for copy placements, observedLockHash (opaque token: project-lock computedHash, global-lock tree SHA, or null), recordedAt}`.

## 3. Core engines (headless, UI-independent)

The core is a **headless engine layer** with a thin UI on top. Engine behavior is fixed here; implementation language is decided with O2 (§7).

### 3.1 Scanner (read-only against skill dirs; writes only to the sidecar via the baseline recorder)

Input: registered project dirs + global locations. Per project:
- **Repo-root awareness**: walk up from the registered dir to the nearest `.git` to establish the repo root; if the registered dir sits inside a larger repo, surface that as a registration hint (the user may want the root).
- **Recursive descent** into subdirectories for per-agent project skill dirs (monorepos), bounded depth ~5, skipping `node_modules`, `.git`, `dist`, `build`, `__pycache__` (mirroring the CLI's own ignore list). Nested installations get directory-qualified aliases (§2) so the duplicate/shadowed check can tell legitimate monorepo nesting from real collisions.
- Enumerate skill folders (canonical `.agents/skills` first, then agent-specific dirs), strict-parse SKILL.md YAML frontmatter (broken YAML is itself a finding, never a crash), resolve symlink targets, read lockfiles **defensively** (`skills-lock.json` v1, `~/.agents/.skill-lock.json` v3; unknown version ⇒ ignore file, derive from disk).
- **Baseline recorder** (the one sidecar writer in the scan path): applies the reconciliation rules in §3.2 — recording first-sight snapshots and re-baselining after detected external updates. This is deliberately *not* part of the Doctor.

Output: immutable snapshot of the domain model. Refresh model in v1: on app focus, after every mutation, and manual refresh — **no file watching in v1** (framework capability; added with O2). **Scans are background-async from day one and single-pass per skill folder** — never synchronous in a startup hook (a competitor shipped an 8-second startup freeze doing exactly that; their fix: background scan after window shows + one walk instead of three).

### 3.2 Doctor (pure and read-only)

The Doctor is a pure function of (snapshot, baselines, upstream cache). **It never writes to skill directories, lockfiles, or the sidecar** — sidecar baseline writes belong to the Scanner's baseline recorder (§3.1).

Three-way comparison per skill: **baseline** (install-time state) vs **disk** (now) vs **upstream** (source now).

**Baseline resolution and reconciliation** (the heart of local-mod detection — and of coexisting with direct CLI usage):
1. Read the current lock hash `L` for the installation (project-lock `computedHash` or global-lock `skillFolderHash`), treated as an **opaque change token** — never reconstructed, only compared to itself over time.
2. If a sidecar baseline exists and `L` ≠ its `observedLockHash` → **another tool updated this skill** (e.g. the user ran `npx skills update` directly). Silently re-baseline: `baselineContentHash` := disk hash now, `observedLockHash` := `L`, refresh placement hashes. No finding. (Documented limitation: a manual edit made in the same window as an external update is masked by the re-baseline.)
3. Else if a sidecar baseline exists → compare disk hash vs `baselineContentHash` → clean or **locally-modified**.
4. Else if the project lockfile has `computedHash` → compute our hash of the installed folder; **only if it equals the lock value** adopt it as the baseline (confirmed-clean, disk-path install). If it differs, treat as *inconclusive*, not modified — blob-path installs record the skills.sh server's opaque `snapshotHash`, which matches nothing locally (verified in [.plans/01-spike-computed-hash.md](../.plans/01-spike-computed-hash.md)) — and fall through to rule 5. A lock-hash mismatch alone must never produce a "locally modified" finding.
5. Else → **baseline-unknown** finding; snapshot current disk state as the baseline going forward (self-healing; edits made before first sight are honestly undetectable). ~~Reconstructing git tree SHAs from the on-disk folder~~ — **cut from v1**: reproducing git's tree hashing (mode bits absent on NTFS, CRLF normalization, symlink entries, tree-sort quirks) is a false-positive minefield on exactly the platform (Windows, D1) and feature (local-mod, D11) we can least afford it; the global lock's tree SHA still serves as the opaque change token in rule 2.

**Copy placements are inside the safety net**: for every `copy` placement, its own baseline hash is recorded (§2). A copy whose disk hash diverges from its placement baseline ⇒ **locally-modified** attributed to that agent's copy (not merely informational). Copy ≠ canonical (with placement baseline intact) ⇒ **copy-drift** (sync problem). Any modified placement or canonical blocks/warns in update flows exactly like canonical modification — otherwise the `--copy` path silently reintroduces the clobber bug this product exists to fix.

**Staleness (outdated)**:
- GitHub-sourced skills: Trees API (tree SHA of the skill folder at head vs provenance hash), token from `GITHUB_TOKEN`/`GH_TOKEN`/`gh auth token` if present; unauthenticated works with conditional requests + caching (§6). **Anchors (implementation refinement, .plans/04)**: global locks carry a true install-time tree SHA; project locks don't (their hash is content/opaque), so project-scope staleness uses a **first-check watermark** — recorded on the first pass (honestly reported as unknown), compared thereafter; watermark keys include the lock token so external updates restart them.
- All other provenance (GitLab/generic-git/well-known/local) **and hand-installed skills with no provenance**: **staleness-unknown** — a visible finding, never a silent pass. Correction from review: the upstream CLI *does* clone+hash-check non-GitHub git-hosted project sources (e.g. GitLab); v1 shipping GitHub-only staleness is a deliberate, temporary **regression vs the CLI we wrap** (cost: no clone infrastructure in v1), not parity. GitLab clone+hash staleness is the first fast-follow.

**Diverged** is three-valued, not boolean: locally-modified × (outdated | current | unknown) →
- modified + outdated = **diverged** (update flows show an explicit clobber warning),
- modified + current = safe local customization,
- modified + unknown = **modified-upstream-unknown** (we cannot tell whether an update would be safe, pointless, or destructive — flagged distinctly, treated with diverged-level caution in update flows).

**Broken**: YAML invalid / `name`/`description` missing (agents fail silently on this) · `name` ≠ directory name · referenced files in SKILL.md body that don't exist.

**Conflicts**: same skill name across scopes/agents — reported with the agent's precedence semantics where documented (Claude Code: enterprise > personal > project > bundled), and an explicit *"precedence unknown for this agent — verify manually"* disclosure where not; broken/dangling symlinks; copy-drift (above). "Remove duplicate" remediation routes through the same diff-preview machinery as updates so the user sees how the two copies differ before deleting one.

Doctor results roll up per project → fleet dashboard badges, with **unknown counted separately from clean** (a fleet of un-checkable skills must never show a green badge).

### 3.3 Mutator (the only component that changes skill state)

Wraps the `skills` CLI as a subprocess (D9): `add`/`remove`/`update` with `-y` + explicit `--agent`/`--skill`/`-g` flags, cwd set to the target project for project scope. **Invocation mechanism (verified, [.plans/02-spike-spawn-stream.md](../.plans/02-spike-spawn-stream.md)):** one-time `npm install --prefix <appdata> skills@<pin>`, then spawn `node <prefix>/.../bin/cli.mjs` directly — no shell on any OS, argv-array safe for arbitrary skill sources, ~10× faster per call than `npx`, version-pinned by construction (`npx` as fallback only). **Never invokes `check`** (destructive alias of `update`). After every mutation: rescan affected scope, **verify the expected outcome on disk — exit codes lie** (verified: `remove -a <agent>` can report success while deleting nothing, and `remove --all` leaves stale lock entries), and record fresh baselines (canonical + placements).

Runtime prerequisites: Node ≥18 on PATH, probed via login shell at startup; missing ⇒ guided setup screen. Bundling a runtime is out of scope for v1.

**WSL stance (v1)**: projects on WSL filesystems (`\\wsl$\…`, `\\wsl.localhost\…`) are **detected at registration and declined with an explicit message** ("WSL-hosted projects aren't supported yet — planned"), never a silent failure. Reasons: UNC paths can't be a Windows subprocess cwd, and the relevant Node/npx typically lives inside the distro. The fast-follow design is `wsl.exe -e npx skills …` execution + an in-distro Node probe (§8).

### 3.4 Planner (previews for everything)

Turns intents into **plans** shown before execution (D5/D8). A plan = list of mutator operations + projected post-state; execution reports per-item success/failure (Dependabot lesson: a grouped failure must never hide which item caused it).

**Preset apply semantics** (precise, because "sync" can destroy): let **A** = the agent set this apply manages = union of the preset items' target agents, intersected with any apply-time agent narrowing.
- **Merge**: adds only — install preset items (for their target agents) that are missing. Nothing is ever removed.
- **Sync**: adds as above, **plus** removals of skill-placements `(skill, agent)` where `agent ∈ A` and no preset item targeting that agent names the skill. **Placements for agents outside A are never touched** — a preset that only manages Claude Code can never remove a Cursor-only skill.
- The preview renders per-agent, explicitly distinguishing "will remove Y (Claude Code — in scope, absent from preset)" from "X untouched (Cursor — outside this preset's scope)".

**Update plans**: per-skill upstream diff for GitHub sources (raw-fetch upstream files, diff vs disk); hash-only summary where content isn't fetchable; clobber warnings on diverged / modified-upstream-unknown / modified placements (§3.2).

### 3.5 Palette command registry

Single registry of commands (navigate to project/skill, run doctor, apply preset, add skill, refresh…) consumed by the ⌘K palette and menus — one source of truth for actions and enablement state.

## 4. Key flows (v1)

1. **Register project** → native dir picker → WSL/UNC check (§3.3) → scan → project appears with doctor badge (+ repo-root hint if applicable).
2. **Add skill** → paste source (`owner/repo`, GitHub/GitLab URL, local path) → choose scope + agents (default: detected) → plan preview → mutator.
3. **Update** → doctor flags outdated → user opens diff (upstream vs disk) → clobber warning if diverged/modified-upstream-unknown/copy-modified → confirm per skill or "update all" → execute → baselines refreshed.
4. **Apply preset** → pick preset + target project(s) → per-project, per-agent plan preview with merge/sync toggle (§3.4) → confirm → per-item report.
5. **Doctor sweep** → automatic on scan; findings navigable from dashboard → each finding deep-links to its remediation flow (update / remove duplicate via diff preview / open in editor / re-link).
6. **Edit a skill** → no embedded editor in v1: "open in editor / reveal in file manager"; the doctor then reports the local modification honestly.

## 5. v1 scope

**In:** fleet dashboard · project + global views · add/remove/update via CLI wrap · Doctor (all D3 checks; staleness for GitHub sources, staleness-unknown surfaced for everything else) · presets with previewed apply · ⌘K palette · skill detail with three-way status + diff · macOS + Windows builds.

**Out (explicitly):** registry search/browse (D18) · shareable preset files (D4) · global OS hotkey (D7) · Linux (D1) · signing (D14) · nightly channel (D15) · package managers (D16) · file watching (post-O2) · embedded skill editor · auto-fix doctor actions · non-GitHub staleness checks (**deliberate v1 regression vs the wrapped CLI**; GitLab clone+hash is the first fast-follow) · **WSL-hosted projects** (declined with a clear message; fast-follow) · `gh skill` deep interop (recognize what's on disk regardless of installer; verify gh's provenance scheme at implementation time — provenance layer is pluggable by design) · plugins/MCP management · telemetry of our own.

## 6. Non-functional commitments

- **Write discipline**: only the Mutator writes to skill directories, only behind a previewed, confirmed plan; only the baseline recorder writes to the sidecar's baselines; the Doctor writes nothing; nobody ever writes to the CLI's lockfiles (D17).
- **Offline-capable** for everything except staleness checks and installs.
- **Rate-limit degraded mode, specified**: GitHub checks use conditional requests (ETags — 304s don't count against the API budget); on 403/429 mid-sweep, remaining skills get **unchecked-this-pass** findings (visible, non-blocking), back off until the reset header, never stall the rest of the scan. Onboarding nudges fleet-scale users toward `gh auth login`/PAT since unauthenticated is 60 req/h.
- **Fail honest**: staleness-unknown and unchecked-this-pass are visible states; unknown lockfile versions degrade to disk-derived state; grouped operations report per-item outcomes.
- **Fast enough at fleet scale**: target ≤2s warm scan for ~25 projects / ~300 skills — hash cache keyed by (path, mtime, size), re-hash only changed folders; cold first scan may be slower and shows progress.

## 7. What this fixes for the framework decision (O2)

Two framework-coupled surfaces (everything else here is framework-independent):

1. **Where the core engine runs** (the big one): webview-JS framework (Tauri/Electron) ⇒ core = pure TypeScript package (`core/`, zero UI imports) in the main/backend context — Tauri needs its fs/shell plugin surface verified for many-file hashing + streamed subprocess output (§8); Electron gets Node `fs`/`child_process` for free. Non-JS framework ⇒ this document becomes the spec for a Rust/Go implementation.
2. **Auto-update mechanics × unsigned builds (D14/D16)**: Tauri's updater mandates its own (free, Ed25519) update signing independent of OS code signing; Electron's autoUpdater/Squirrel conventionally expects OS-signed artifacts (hard requirement on macOS). Unsigned-first auto-update needs a spike on whichever candidate wins; the fallback for earliest builds is a "new release available" prompt linking to GitHub Releases instead of in-place auto-update.

Recommended repo shape at scaffold time regardless of O2: `core/` (headless engines + tests) · `app/` (UI shell) · `docs/` — with the t3code lessons applied (AGENTS.md with CI gates, `.plans/` per-change design docs, narrow CI jobs).

## 8. Implementation-time verification tasks

Tracked here so "verify later" is a commitment, not a vibe:

1. ~~**`computedHash` recipe**~~ — **DONE 2026-07-16** ([.plans/01-spike-computed-hash.md](../.plans/01-spike-computed-hash.md), `spikes/computed-hash/hash.mjs`): recipe reproduced byte-exactly (sha256 over relPath+content, localeCompare sort, symlinks excluded). Key finding: blob-path installs store the server's opaque `snapshotHash` instead — §3.2 rule 4 updated to a match-or-inconclusive procedure.
2. **`gh skill` provenance scheme** — **moved to post-v1 backlog** (2026-07-16, user call; see [plan.md](plan.md)): our app never invokes `gh skill`; unknown provenance already degrades honestly. Revisit only on real user demand.
3. **Tauri shell streaming** (if Tauri wins O2): confirm line-by-line stdout/stderr streaming API for spawned processes.
4. **Unsigned auto-update spike** (§7.2) on the winning framework.
5. **WSL fast-follow design**: `wsl.exe -e` mutation path + in-distro Node probe + path mapping.
6. **Lockfile drift watch**: the `skills` CLI ships weekly; pin the wrapped CLI version and add a canary test that fails loudly when lockfile schema/flag behavior changes.
7. **Ad-hoc codesign step (macOS/Apple Silicon)**: the release pipeline must `codesign --sign -` (free, no Apple ID) from the very first build, or arm64 users get "app is damaged" instead of the normal Gatekeeper flow — a shipped competitor hit exactly this.
8. ~~**Windows `npx` spawn shape**~~ — **DONE 2026-07-16** ([.plans/02-spike-spawn-stream.md](../.plans/02-spike-spawn-stream.md), CI-validated on windows-latest): chosen mechanism is a pinned npm-prefix install + direct `node cli.mjs` spawn, no shell on any OS; harness handles line assembly, partial-line flush, and tree-kill watchdogs.
