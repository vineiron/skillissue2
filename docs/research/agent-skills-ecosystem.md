# Agent Skills Ecosystem (researched 2026-07-16)

How skills work across agents — the domain model skillissue2 manages.

## The spec

- Canonical open spec: [agentskills.io/specification](https://agentskills.io/specification) (mirrored in [anthropics/skills](https://github.com/anthropics/skills)). A skill = a folder containing `SKILL.md` (YAML frontmatter + markdown body) plus optional supporting files.
- Required frontmatter: `name` (1–64 chars, lowercase alnum + hyphens, **must match the parent directory name exactly** — a classic breakage point and a trivial doctor check) and `description` (1–1024 chars; literally what agents match against for auto-triggering).
- Optional per spec: `license`, `compatibility`, `metadata` (free string map — the *only* place a version can live, by convention `metadata.version`, rarely used), `allowed-tools` (experimental).
- **Spec-compliant runtimes ignore unknown frontmatter keys** → agent-specific extensions degrade gracefully (a warning-level doctor finding, not an error).
- Claude Code extends the spec with non-portable fields: `when_to_use`, `argument-hint`, `arguments`, `disable-model-invocation`, `user-invocable`, `disallowed-tools`, `model`, `effort`, `context: fork` + `agent`, `hooks`, `paths`, `shell`.

## Where skills live per agent (v1-relevant subset)

| Agent | Project | Global |
|---|---|---|
| Claude Code | `.claude/skills/` (walks up to repo root and down into monorepo subdirs) | `~/.claude/skills/` (or `$CLAUDE_CONFIG_DIR/skills`) |
| Codex CLI | `.agents/skills/` | `~/.agents/skills/`, plus `/etc/codex/skills` (admin) |
| Cursor | `.agents/skills/` (native SKILL.md support emerging; `.cursor/rules/*.mdc` is the older rules system) | `~/.cursor/skills/` |
| GitHub Copilot | `.github/skills/`, `.claude/skills/`, or `.agents/skills/` | — |
| opencode | `.opencode/skills/` + reads `.claude/skills/` and `.agents/skills/` | `~/.config/opencode/skills/`, `~/.claude/skills/`, `~/.agents/skills/` |
| Amp | `.agents/skills/` + reads `.claude/skills/` | `~/.config/agents/skills/` + `~/.claude/skills/` |
| Gemini CLI | skills ship inside extensions: `~/.gemini/extensions/<ext>/skills/<name>/` | same |
| Windsurf → **Devin Desktop** (rebranded 2026-06-02) | `.windsurf/skills/`; new builds prefer `.devin/rules/` | — |

Plus ~65 more agents handled by the `skills` CLI's table (see [skills-cli.md](skills-cli.md)) — the canonical `.agents/skills/` + symlink model covers most of them. Don't hard-code brand names (Windsurf→Devin is the cautionary tale).

## Versioning reality

There is **no cross-agent version field**. The only working staleness mechanism in the wild is content hashing (the skills CLI's GitHub tree SHA / SHA-256 approach). Claude Code plugins have an optional semver `version` in `plugin.json` (fallback: git commit SHA) — plugins only, not bare skills. → Our doctor must be hash-based, never semver-based.

## Facts that shape the doctor (ranked by value, per research)

1. **Local-modification detection** — hash installed files at install time, re-hash on scan. *No existing tool does this*; prevents silent data loss on update. Highest value.
2. **Malformed frontmatter** — Claude Code fails *silently*: the skill still loads/invokes by name, but with empty metadata it can never auto-trigger; only visible via `claude --debug`. The doctor must parse + validate YAML itself, not just check "does it load". Also: name↔directory mismatch (spec violation, trivial to check).
3. **Staleness vs upstream** — same hash approach the skills CLI validated (tree SHA for GitHub, clone+hash otherwise); some sources are inherently un-checkable (mark them as such).
4. **Collisions/shadowing** — Claude Code documented precedence: enterprise > personal > project > bundled; skill beats same-name command; plugin skills namespaced (`plugin:skill`); nested monorepo skills get directory-qualified aliases. The doctor should *surface* shadowing, not block it.
5. **Missing referenced files** — SKILL.md links to scripts/references that don't exist on disk.
6. **Per-agent unsupported fields** — advisory only (spec says unknown keys are safely ignored).

## gh skill — GitHub's official CLI entrant (verified 2026-07-16)

GitHub CLI v2.90.0 added **`gh skill`** ([changelog 2026-04-16](https://github.blog/changelog/2026-04-16-manage-agent-skills-with-github-cli/), [manual](https://cli.github.com/manual/gh_skill)) — in **preview**, "subject to change without notice". Five subcommands: `install`, `preview` (print SKILL.md without installing — a read-only inspect step GitHub itself recommends because skills aren't verified and may contain prompt injections), `search`, `update`, `publish`. Cross-host: Copilot, Claude Code, Cursor, Codex, Gemini CLI.

Implications: there are now **two major installers** (npx `skills`, `gh skill`) whose installs must both show up correctly in skillissue2. At implementation time, verify on-disk behavior: where `gh skill` installs, what provenance it records (frontmatter fields? lockfile? whether it interoperates with the `skills` lock format), and how its `update` decides staleness. Design the provenance/doctor layer to accept multiple provenance schemes from day one.

## Adjacent standards & context

- **AGENTS.md** — the always-on-context file standard (OpenAI, Sourcegraph, Google, Cursor collaboration; 60k+ repos). Distinct from skills; out of scope for v1 but the same audience.
- **Plugins (Claude Code)** — a packaging layer bundling skills/agents/hooks/MCP; a skill folder with `.claude-plugin/plugin.json` auto-loads as a zero-install plugin. We should at least not misreport plugin-provided skills.
- **Security posture**: skills.sh is uncurated (installs-ranked, ~905k skills indexed, basic malware scan via Socket/Snyk/ATH). Anthropic's own guidance: treat installing a skill like installing software; audit bundled files. Snyk's 2026 "ToxicSkills" research claims 36% of public-marketplace skills carry prompt-injection risk. → diff-before-apply and provenance display aren't just UX niceties; they're the trust story.
- Claude Code ships its own `/doctor` (context-budget focused) — the word is used in-ecosystem for narrower purposes (see O3 naming question).
