# vercel-labs/skills — CLI Deep-Dive (verified 2026-07-16)

Source-level research of the tool we interoperate with (decision D9). All facts verified against `src/*.ts` on `main`, the npm registry, and live API calls.

## Identity

- Repo: [github.com/vercel-labs/skills](https://github.com/vercel-labs/skills) — created 2026-01-14, ~26.3k stars, 895 open issues, pushed daily. Registry/leaderboard: [skills.sh](https://skills.sh).
- npm package: literally `skills` (v1.5.18). **Name anomaly**: the npm name existed since 2016 for an unrelated package; Vercel's first publish was v1.0.1 (2026-01-17).
- ⚠️ **License ambiguity**: `package.json` declares MIT, but there is **no LICENSE file in the repo** and GitHub's detector reports none. Don't copy code from it until that's settled; independent reimplementation of facts (path tables) is fine.
- **CLI-only**: `package.json` has only `bin` (`skills`, `add-skill` → `bin/cli.mjs`) — no `main`/`exports`. There is no supported library API. Node ≥18, single runtime dep (`yaml`).
- npm downloads (~53M/month) are inflated by ephemeral `npx` runs in CI/agent sandboxes — use stars/release cadence as the adoption signal instead.

## Command surface (from `src/cli.ts`)

| Command | Aliases | Notes |
|---|---|---|
| `add` | `i`, `install`, `a` | Flags: `-g/--global`, `-a/--agent <agents\|*>`, `-s/--skill <skills\|*>`, `-l/--list`, `-y/--yes`, `--copy` (copy instead of symlink), `--all`, `--full-depth`, `--metadata <json>`, `--subagent <names>` |
| `remove` | `rm`, `r` | `-g`, `-a`, `-s`, `-y`, `--all` |
| `update` | `upgrade`, **`check`** | ⚠️ **`check` is the same command — it finds outdated skills and immediately reinstalls them. There is no dry-run/report-only mode.** Flags: `-g`, `-p/--project`, `-y`; optional skill-name filters. |
| `list` | `ls` | `-g` (default project scope), `-a`, **`--json`** (machine-readable, no ANSI — useful for us) |
| `find` | `search`, `f`, `s` | `--owner <github-owner>`; non-interactive with query or non-TTY |
| `use` | | Print/pipe a skill prompt without installing; `--agent` launches interactively |
| `init [name]` | | Scaffolds minimal SKILL.md (name + description only) |
| `experimental_install` | | Restore all skills from project `skills-lock.json` |
| `experimental_sync` | | Crawl `node_modules` for bundled SKILL.md files |

## Source formats accepted

Local paths; `owner/repo` GitHub shorthand (plus `/subpath`, `@skill-name`, `#ref`); `github:`/`gitlab:` prefixes; full GitHub/GitLab tree URLs; generic `git@`/`ssh://` URLs; any other HTTPS URL treated as a **well-known publisher** (`/.well-known/agent-skills/index.json`, schema `schemas.agentskills.io/discovery/0.2.0`, sha256-digest-verified artifacts, 50MB/1000-file caps; legacy `/.well-known/skills/index.json` also supported). Additional providers in-tree: Hugging Face, Mintlify (legacy), and Claude Code plugin manifests (`.claude-plugin/marketplace.json`).

## Install model (critical for our data model)

Skills are canonically stored **once**:
- Project: `.agents/skills/<skill-name>/`
- Global: `~/.agents/skills/<skill-name>/` (or `$XDG_CONFIG_HOME/agents/skills`)

Agents whose skills dir *is* `.agents/skills` (about half of the 73 supported — cursor, codex, gemini-cli, github-copilot, opencode, warp, zed, …) read the canonical dir directly. All others (claude-code, windsurf, cline global, roo, trae, …) get a **symlink** from their agent-specific dir back to the canonical folder. `--copy` switches to real file copies (needed on locked-down Windows). Claude Code: project `.claude/skills`, global `$CLAUDE_CONFIG_DIR/skills` or `~/.claude/skills`.

Implication: skillissue2's per-project view should model **canonical store + per-agent links**, and link health (broken/missing symlinks) is part of the doctor.

## Lockfiles (both undocumented; format already breaking-changed once)

1. **Global** — `~/.agents/.skill-lock.json` (or `$XDG_STATE_HOME/skills/.skill-lock.json`). Schema `version: 3` — **any file with version <3 is wiped** (users had to reinstall). Per-skill: `source`, `sourceType`, `sourceUrl`, `ref`, `skillPath`, `skillFolderHash` (GitHub **tree SHA** of the skill folder), `installedAt`, `updatedAt`, optional `pluginName`.
2. **Project** — `skills-lock.json` at project root (schema `version: 1`, designed to be committed, alphabetically sorted). Per-skill: `source`, `sourceUrl`, `ref`, `sourceType`, `skillPath`, `computedHash` (**SHA-256 over file contents**, not a tree SHA), optional `subagents`.

## Update semantics ("outdated" means…)

- GitHub sources: `GET /repos/{owner}/{repo}/git/trees/{branch}?recursive=1` (ref→main→master fallback), extract the skill folder's tree SHA, compare with locked `skillFolderHash`. Token resolution: `GITHUB_TOKEN` → `GH_TOKEN` → `gh auth token` (only after a 401/403/404).
- Non-GitHub project sources: fresh clone + recompute SHA-256 vs `computedHash`.
- Well-known/local/generic-git: marked un-checkable, skipped with a manual-reinstall hint.
- **It never re-hashes the user's on-disk copy** → local hand-edits are invisible and get silently overwritten on update. Malformed SKILL.md (missing name/description) is silently *excluded from discovery*, never flagged. → Both are exactly the doctor gaps we fill (D3).

## Registry APIs (unauthenticated, verified live)

- Search: `GET https://skills.sh/api/search?q=<query>&limit=<n>&owner=<owner>` → `{skills:[{id, name, skillId, installs, source}], …}` (min query length 2). Overridable via `SKILLS_API_URL`.
- Download snapshot: `GET https://skills.sh/api/download/{owner}/{repo}/{slug}` → `{files:[{path, contents}], hash}` (fast-path; CLI falls back to `git clone` on any failure). Overridable via `SKILLS_DOWNLOAD_URL`.
- Leaderboard ranks by installs over an 8-week window from CLI telemetry — popularity, not curation.

## Telemetry

Fire-and-forget GETs to `add-skill.vercel.sh/t` (usage: source, skill names, agents, detected coding agent, version) and `add-skill.vercel.sh/audit` (security-audit lookup; surfaces `ath`/`socket`/`snyk` labels in the add UI — undocumented endpoint, don't build on it). Disabled by `DISABLE_TELEMETRY`/`DO_NOT_TRACK` or detected CI.

## Implications for skillissue2 (refines D9)

1. **Wrap for mutations, never for reads**: shell out to `skills add/remove/update --json`-style flows for installs (it maintains the 73-agent table and all source resolution). Never shell out to `check` — it mutates.
2. **Build the doctor as an independent read-only engine**: recompute SHA-256 folder hashes + GitHub tree SHAs ourselves; diff disk vs lockfile vs upstream. This yields outdated AND locally-modified AND broken detection — none of which upstream has.
3. **Read lockfiles defensively**: treat `.skill-lock.json` v3 / `skills-lock.json` v1 as an interop surface that can break (it already did once); re-derive state from directory scans when the lockfile is missing/unknown-version.
4. **skills.sh search/download APIs are viable in-app registry backends** (unauthenticated, self-host-overridable) for palette search and preset building — pending user decision (O11).
5. On Windows, expect the `--copy` path (symlink restrictions) — link-vs-copy state must be part of our data model.
