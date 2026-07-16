# Competitive Landscape — AI Agent Skill Management (July 2026)

> Researched 2026-07-16. All GitHub links were verified live (HTTP 200) during research.
> Star/fork counts came from rendered GitHub pages (the API was rate-limited) — treat as directionally correct, re-verify before quoting externally.

**TL;DR:** the space is crowded — 15+ actively maintained tools overlap with skillissue2's planned feature set, and JetBrains/Zed now bundle skill managers into their editors. The verified open gaps: **(1) local-modification detection** (no tool re-hashes installed files against the install-time baseline — `vercel-labs/skills` itself silently clobbers local edits on update), **(2) project-fleet-first IA** (every competitor leads with agents/tools as the primary axis; none leads with "here are my N projects, K need attention"), **(3) chezmoi-style diff-before-apply** for bulk operations across many projects.

---

## 1. Direct competitors — desktop GUI skill managers

| Tool | Stack | Notes |
|---|---|---|
| [xingkongliang/skills-manager](https://github.com/xingkongliang/skills-manager) | Tauri 2 + React 19 + Rust, MIT | **The closest competitor** (~3.1k★, v1.28.3 released 2026-07-12, 59 releases). Already ships: presets (named skill groups, one-click activate/deactivate per workspace), global/project/linked workspaces, batch enable/disable/export/delete, multi-tool sync to 16+ agents via symlink/copy, update tracking for git-based skills, GitHub-backed multi-device sync with conflict resolution. |
| [iamzhihuix/skills-manage](https://github.com/iamzhihuix/skills-manage) | Tauri 2, Apache-2.0 | ~2.1k★, v0.10.0 (2026-04-30). 20+ platforms, "Collections" for batch-installing skill groups, "Discover scan" for project-level skill libraries (incl. Obsidian vaults), Markdown preview + AI explanation generation. No presets/doctor/palette terminology. |
| [jiweiyeah/Skills-Manager](https://github.com/jiweiyeah/Skills-Manager) | Tauri 2 + React 19 + Radix + Monaco | 29+ tools. Has an actual ⌘K/Ctrl+K **command palette** (app-navigation focused, not deep cross-project bulk actions). |
| [qufei1993/skills-hub](https://github.com/qufei1993/skills-hub) | Tauri + React, MIT | ~1.1k★, v0.7.1 (2026-07-10). Global-vs-project scope per skill, bulk tag/target/enable/delete, 46 built-in tool adapters, **scheduled auto-updates with visible failure summaries** — closest existing analog to "bulk apply + doctor-ish reporting". Documents symlink→copy fallback for platforms without symlinks. |
| [umutbozdag/agent-skills-manager](https://github.com/umutbozdag/agent-skills-manager) | Next.js local web app | Explicit **"Projects" feature**: add project dirs manually or full-system scan auto-discovering `.cursor/skills`, `.claude/skills`, `.agents/skills`; bulk copy/move/delete/toggle; built-in terminal (node-pty); enable/disable via `SKILL.md` ⇄ `SKILL.md.disabled` rename. |
| [Shpigford/chops](https://github.com/Shpigford/chops) | Native SwiftUI + SwiftData, macOS 15+ | Zero-webview philosophy. FSEvents real-time file watching, symlink-based dedup, built-in editor, Collections. No multi-project registry or doctor found. |
| [Skills Desktop](https://skills-desktop.vercel.app/) | Native macOS, MIT | 69 agents, central `~/.agents/skills/` store distributed via symlinks, **symlink-health view** (valid/broken/inaccessible/missing) — effectively a link-integrity doctor. |

## 2. CLI / TUI managers

| Tool | Notes |
|---|---|
| [vercel-labs/skills](https://github.com/vercel-labs/skills) · [skills.sh](https://www.skills.sh/) | The de-facto universal installer (`npx skills`, v1.5.18): ~70 agents, commands `add`/`remove`/`list`/`find`/`update`/`init`/`use`. Lockfile with GitHub tree-SHA staleness checks. **We wrap this** (D9). Registry site skills.sh is uncurated, ranked by install telemetry (905k+ skills indexed). |
| [luongnv89/asm](https://github.com/luongnv89/asm) | CLI + Ink TUI, 19 tools. `asm audit` (duplicates), `asm audit security` (malicious-pattern scan), `asm eval` (quality scoring), **`asm doctor`** (env troubleshooting), JSON output + `--yes` for scripting. |
| [skills-check](https://github.com/voodootikigod/skills-check) · [skillscheck.ai](https://www.skillscheck.ai/) | CLI-only health-check toolkit, 14 subcommands including a literal **`doctor`**, plus check/audit/lint/budget/verify/policy/fix; CI/GitHub Actions integration. Owns the "doctor" term in the CLI space. |
| [rohitg00/skillkit](https://github.com/rohitg00/skillkit) · [skillkit.sh](https://skillkit.sh) | "Package manager" aggregating 34+ sources / 400k+ marketplace skills, auto-translates across 46 agent formats, security scanning + team workflows. Product Hunt #3 Product of the Day. |
| [Skilled](https://www.producthunt.com/products/skilled-2) | Zero-network local TUI dashboard (launched 2026-05-21): reads agent history (Claude Code, OpenCode, Codex, Grok, Droid), usage frequency/trends per project, staleness heuristics ("unused 30+ days"). |
| Long tail | skillfish (one-command multi-agent install), myskills (MCP-server app, reversible ops), wanghuan9/skill-manager (MCP server, git-aware change tracking), asgard-ai-platform/skills (301 curated skills) — via [this roundup](https://agentskillshub.top/best/skill-management-tools/). |

## 3. IDE built-ins (the "free incumbent" threat)

| Tool | Notes |
|---|---|
| [JetBrains AI Assistant Skill Manager](https://blog.jetbrains.com/ai/2026/04/skill-manager-and-skill-repository/) | Bundled in all JetBrains IDEs since ~April 2026. Three-tier scoping (IDE-wide / project shareable via VCS / agent-specific), built-in prompt-injection & exfiltration screening. Proprietary. |
| [Zed Skills Manager](https://zed.dev/docs/ai/skills) | Built into Zed's Agent Panel (cmd-alt-l). |

Competing against "it's already in my editor" is harder than competing against other standalone apps — a standalone tool needs a cross-editor, cross-project reason to exist (which is exactly the fleet angle).

## 4. Team / governance layer

| Tool | Notes |
|---|---|
| [Cloudskill](https://www.cloudskill.com/) | SaaS: skill version control with revert, per-person access-policy matrix, submit/approve workflow, audit log. Positioned against Snyk's 2026 "ToxicSkills" research (claims 36% of public-marketplace skills carry prompt-injection risk). |
| [Agent Skill Harbor](https://github.com/skill-mill/agent-skill-harbor) | GitHub-native, DB-less serverless team skill catalog (`npx agent-skill-harbor init` + Actions + Pages). |

## 5. Doctor-adjacent

| Tool | Notes |
|---|---|
| [tyabu12/claude-config-doctor](https://github.com/tyabu12/claude-config-doctor) | Health-check skill detecting *semantic* conflicts across CLAUDE.md, rules, commands, hooks, settings — Claude Code only. |

---

## Verified gaps (what nobody does)

1. **Local-modification detection.** Confirmed by reading `vercel-labs/skills` source (`src/skill-lock.ts`, `src/update.ts`): it records a GitHub tree SHA per skill at install and compares only upstream-vs-lockfile on update — it never re-hashes installed files, so local edits are undetectable and silently overwritten. No reviewed competitor closes this gap.
2. **Project-fleet-first information architecture.** All reviewed GUIs lead with agent/tool as the primary axis; projects are secondary. Nobody offers a Dependabot-alerts-style rollup ("7 of 23 registered projects need attention").
3. **Diff-before-apply for bulk operations** (chezmoi's `diff` → `apply` pattern) when a preset touches many projects at once.

## UX patterns worth stealing

- **chezmoi**: `diff` previews exact change-set before `apply`; per-machine exceptions via ignore rules ([docs](https://www.chezmoi.io/user-guide/manage-machine-to-machine-differences/)).
- **Dependabot**: grouped updates — same dependency across many directories collapsed into one PR ([changelog](https://github.blog/changelog/2026-02-24-dependabot-can-group-updates-by-dependency-name-across-multiple-directories/)). Caveat to avoid: grouped failure doesn't say which item caused it.
- **VS Code**: `.vscode/extensions.json` workspace recommendations + non-blocking nudge banner; update badges on the extension icon ([docs](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace)).
- **Raycast**: palette as the *primary action surface* — search-and-install inline without leaving the palette; extensions behave like apps inside the palette ([docs](https://developers.raycast.com/basics/install-an-extension), [design writeup](https://destiner.io/blog/post/designing-a-command-palette/)).
- **skills-check / asm**: finding taxonomy (stale / broken / duplicate / insecure) for doctor-report categories.
