# Phases 3–4 — UI shell + mutations + presets (plan.md)

Date: 2026-07-16 · Status: feature-complete · Commits: 0a923a7 → 4006227

## What shipped

Fleet dashboard (attention rollup, unknown counted separately) · project/global
scope views (placement pills, provenance, findings with evidence) · ⌘K palette
wired to a real command registry · project registration (dir picker, WSL/UNC
decline, repo-root hint) · add/update/remove skill flows with review-then-update
gating and disk-verified reports (exit codes lie → user-visible) · Node/npm
login-shell probe (Electron can't self-run as node; runAsNode fuse off) ·
paste-tolerant source parsing (skills.sh commands + links; dogfood finding #1) ·
presets: editor, save-from-project, bulk multi-project apply with per-project
plan previews and per-item verified reports; plans recomputed server-side at
confirm time.

## Original feature-list coverage (user's kickoff message)

- list of dirs/projects ✅ (registry + fleet dashboard)
- per-project skill list ✅ · add/remove/update skill(s) ✅ (single + bulk via presets)
- scan/doctor for skills needing update ✅ (plus 8 more finding types than asked)
- presets: create ✅ manage ✅ apply to project AND projects ✅
- command palette ✅ (in-app ⌘K per D7)

## Deliberately still open

- Upstream content-diff view (review-then-update currently shows finding
  evidence, not file diffs) — next candidate tranche.
- Global-scope mutations (project-scope only in v1 UI).
- Onboarding polish, app icon, empty states (Phase 4 tail) · Phase 5 release.

## Exit criteria status

macOS dogfood: registration/scan/doctor/add verified by the maintainer live
(found the paste-tolerance gap — fixed same day). Windows: builds green in CI
release-smoke; interactive dogfood still pending (needs a Windows machine or VM).
