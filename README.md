# skillissue2

**Manage AI agent skills across all your projects — from one place, honestly.**

Skills (SKILL.md folders that teach coding agents like Claude Code, Cursor, and Codex how to work) are exploding — but managing them across many project directories is manual and error-prone. skillissue2 gives you a **fleet view** of every project, a **read-only doctor** that tells you the truth about every skill, and **presets** to keep many projects in sync.

<!-- SCREENSHOT: fleet dashboard — docs/screenshots/fleet.png -->
<!-- ![Fleet dashboard](docs/screenshots/fleet.png) -->

## Why this one

- **Projects first.** The home screen is your fleet: _"3 of 12 projects need attention."_ Every other tool leads with agents; real work is organized by project.
- **A doctor that detects local edits.** skillissue2 baselines every skill at install and re-hashes on scan — it's the only tool that can tell you _"you modified this skill, and updating would clobber your changes."_ Verified gap: the ecosystem's standard CLI silently overwrites local edits on update.
- **Honesty as a feature.** Unknown is never shown as clean. Exit codes from wrapped tools are never trusted — every mutation is verified on disk, and the report tells you what _actually_ happened. Rate-limited checks say when they'll resume.
- **Diff before anything.** Preset applies preview every add/removal per project before touching anything. Updates show the upstream file diff first.

## Features

- 🗂 **Fleet dashboard** — register any project folders; severity rollups per project
- 🩺 **Doctor** — outdated (vs GitHub upstream), locally-modified, diverged, broken frontmatter (agents fail _silently_ on it — we parse for real), missing referenced files, duplicate/shadowed skills with precedence notes, broken symlinks, copy drift, orphaned lock entries
- ➕ **Add / update / remove** skills per project — paste `owner/repo`, a GitHub/GitLab URL, a local path, or a skills.sh command/link straight from the copy button
- 📦 **Presets** — save a project's setup, apply it to many projects at once with per-project previews (merge = add-only · sync = also remove what the preset manages)
- 🔍 **Diff vs upstream** — see exactly what an update would change, file by file
- ⌘K **Command palette** — jump to any project, run any action
- 🤝 **Coexists with the CLI** — installs via the pinned [`skills`](https://github.com/vercel-labs/skills) CLI, reads its lockfiles defensively, never fights it (external updates are recognized, not misreported)

Works with the whole [Agent Skills](https://agentskills.io) ecosystem: Claude Code, Cursor, Codex CLI, GitHub Copilot, opencode, Windsurf/Devin, Amp, and every agent reading the canonical `.agents/skills` layout.

## Install

> **Status: v0.1 — early.** Builds are currently unsigned (signing is first on the backlog), so both OSes make you click through a warning once.

Download the installer for your OS from **[Releases](https://github.com/vineiron/skillissue2/releases/latest)**:

- **macOS** (Apple Silicon or Intel): open the `.dmg`, drag the app to Applications. First launch is blocked by Gatekeeper → **System Settings → Privacy & Security → scroll to "skillissue2 was blocked" → Open Anyway** (needed once).
- **Windows** (x64): run the setup `.exe`. SmartScreen warns → **More info → Run anyway** (needed once). Note: Windows 11 machines with _Smart App Control_ enabled may block unsigned apps outright.

### Requirements

- macOS or Windows x64 (Linux planned).
- **Node.js ≥18 — only for installing/updating/removing skills** (operations run through the pinned `skills` CLI). Browsing, scanning, the doctor, diffs, and presets previews all work without Node. If Node is missing, the app shows a guided message.
- Optional: set `GITHUB_TOKEN` (a [zero-scope token](https://github.com/settings/tokens)) to raise GitHub check limits from 60/h (shared per IP) to 5,000/h — only matters at fleet scale.

## Develop

```
pnpm install
pnpm dev                                  # hardened Electron shell, hot reload
pnpm typecheck && pnpm test && pnpm lint  # the gates — must pass before any PR
pnpm --filter @skillissue2/app test:e2e   # Playwright drives the built app
```

Node ≥20 + pnpm ≥10. Layout: `core/` (headless engines — scanner, doctor, mutator, planner; zero Electron imports, 78 tests) · `app/` (Electron main/preload/renderer) · `docs/` (decision log, locked architecture, research) · `.plans/` (per-change design notes & incident reports). Start with [AGENTS.md](AGENTS.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Docs

- [Decision log](docs/decisions.md) — every product/tech decision with rationale (D1–D22)
- [Architecture](docs/architecture.md) — locked; the doctor's three-way baseline model lives here
- [Build plan](docs/plan.md) · [Research](docs/research/) — competitive landscape, skills-CLI internals, Tauri-vs-Electron deep-dive

## License

[MIT](LICENSE)
