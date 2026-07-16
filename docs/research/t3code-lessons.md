# Lessons from t3code (researched 2026-07-16)

[github.com/pingdotgg/t3code](https://github.com/pingdotgg/t3code) — "minimal web GUI for coding agents" (wraps Codex, Claude Code, Cursor CLI, OpenCode) by T3 Tools Inc. ~14k★, MIT, 190+ releases, still labeled Alpha. Studied as a *process/governance* reference, not an architecture template (it's a funded, team-scale monorepo — Effect-TS event-sourcing server, Clerk auth, relay infra — far heavier than skillissue2 needs).

## Worth copying

1. **Top-level AGENTS.md** with: task-completion gates ("these commands must pass"), a short prioritized-values list (performance/reliability/predictability), and a package-boundary map. Ours should be proportionally smaller.
2. **`.plans/` directory of numbered, incremental design docs** (theirs: `01-…` through `20-…` + README index) — lightweight ADRs written per significant change instead of one big architecture doc that goes stale. Direct fit for our docs-first approach.
3. **Blunt CONTRIBUTING + PR template** stating what's likely to be merged, screenshots required for UI changes, video for motion — but tuned to an *open* posture ("we review promptly; here's how to make review easy"), unlike their "not accepting contributions right now".
4. **Narrow CI jobs** (check / typecheck / test / lint as separate jobs) plus a **release-smoke job that dry-runs release scripting on every normal CI run** — catches release breakage before tagging.
5. **Auto-generated GitHub release notes** (`generate_release_notes: true`) instead of a hand-maintained CHANGELOG, while the team is small.
6. **Distribution via native package managers** once real builds exist: `winget install`, `brew install --cask`, AUR — plus GitHub Releases. Meet users where they are.
7. **Stable + nightly channels** with a cron nightly that first checks "any commits since last nightly?" and skips empty releases. (Adopt only when there's demand — O7.)
8. **pnpm `catalog:`** version catalogs to pin shared dep versions once across the monorepo.
9. **A schema/contracts package that is explicitly runtime-free** ("schema-only — no runtime logic"), documented as a rule so it can't grow dependencies.
10. **Automated contributor trust** (mitchellh/vouch bot + plain-text allow/deny list `VOUCHED.td`) instead of a CLA — adopt only if/when spam becomes a problem.

## Deliberately NOT copying

- **Closed contribution posture** — right for a company repo moving fast; wrong for a genuinely community-open project.
- **The full signed multi-OS release pipeline** (Apple API keys, Azure Trusted Signing, paid Blacksmith runners, cross-compiled node-pty) on day one — premature before a working v1; start on free runners, add signing later (O5).
- **Electron + Effect-TS event-sourcing architecture** — their needs, not ours. Notably, t3code's own AGENTS.md points to a *Tauri* app (Dimillian/CodexMonitor) as "a feature-complete, strong reference implementation".
- **Missing hygiene files**: t3code ships no CODE_OF_CONDUCT/SECURITY/GOVERNANCE/issue templates — fine for them, but an open skillissue2 likely wants at least CoC + SECURITY.md (O4).
