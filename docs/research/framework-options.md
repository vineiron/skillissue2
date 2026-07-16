# Desktop Framework Options (researched 2026-07-16)

Status: **decision deferred (O2)** until architecture + scope are locked. This captures the research so the decision is fast when we get there.

Requirements driving the comparison: macOS + Windows at v1 (Linux later, per D1); watch + read/write arbitrary user directories; spawn and stream CLI subprocesses (`npx skills`); command-palette-first UI; signed auto-update pipeline; open-source contributor accessibility.

## Ranked recommendation from research

**macOS-first:** 1) Tauri 2 · 2) SwiftUI (only if macOS-forever — excluded by D1) · 3) Wails v2 · 4) Electron · 5) vercel-labs/native
**Cross-platform day one (our case):** 1) **Tauri 2** · 2) Electron · 3) Wails v2 · 4) vercel-labs/native

## Tauri 2 — recommended candidate

- 109k★, dual MIT/Apache-2.0, Rust core + any web frontend → React + [cmdk](https://cmdk.paco.me/) (the reference palette library) drops in unmodified.
- FS plugin: dialog-picked paths auto-added to scope + `persisted-scope` plugin keeps them across restarts — exactly the "register arbitrary project dirs" pattern. `watch()`/`watchImmediate()` for directory watching.
- Shell plugin: `Command.create().spawn()` gated by a capability allowlist (we'd allowlist `npx`/`node`/`skills`).
- Updater: signed updates mandatory, documented macOS notarization + Windows Authenticode pipeline.
- Costs: capability JSON is a real one-time engineering task; needs some Rust at the edges; 3-platform CI matrix. Verify the *streaming* stdout API shape at implementation time (docs favored buffered output; streaming believed solid but not source-quoted in research).
- Ecosystem validation: our three biggest competitors all ship on Tauri — it demonstrably fits this exact app category.

## Electron — credible fallback

- 122k★, MIT. Pure JS/TS everywhere; unrestricted Node fs + chokidar + child_process; electron-builder/updater is the most battle-tested signing/auto-update pipeline in desktop (VS Code, Slack, Figma). t3code ships on it.
- Costs: 80–200MB installers vs Tauri's 2–10MB, ~1.4–3.2s cold start vs ~0.3–0.4s, 2–3× idle RAM; "Electron fatigue" optics for a small utility.

## vercel-labs/native ("Native SDK") — rejected for v1, revisit at 1.0

Two independent research passes converged on the same verdict. As of 2026-07-16:

- The current architecture (custom Zig rendering engine — "no browser, no WebView, no JS runtime in the binary") shipped **2026-07-08, 8 days before research**, as a rename+rewrite of "zero-native" (itself ~6 weeks old, open-sourced June 2026). 8 releases in the final 6 days, all breaking-scale. Apache-2.0, ~6.3k★, v0.5.1.
- **Single-maintainer bus factor**: one author dominates commits; drive-by contributions otherwise. Vercel Labs archives repos at a nontrivial rate.
- **Missing capabilities we need**: no file-watching API at all (hand-roll per-OS in Zig); shortcuts are in-window only (global-hotkey feature request open since 2026-05, unaddressed — moot for us since D7 chose in-app palette, but indicative); no cmdk-equivalent palette component; Windows/Linux code signing undocumented (macOS notarization is the only documented path); Linux tray unsupported.
- TS authoring is a restricted AOT-compiled subset: **no npm packages, no Promise/async-await, no JSON/regex/eval** — existing TS logic and libraries don't port; you shell out via `fx.spawn` instead.
- Windows "stable" label is generous: its WebView layer became real 6 days before research; open issues show Windows build/ABI breakage May–July 2026. No production apps found beyond bundled examples.
- Genuinely interesting: unique tech, permission model fits multi-dir filesystem work, docs unusually thorough for its age, self-hosted Ed25519-signed updates (though "does not silently install" — you build the update UX).

**Re-evaluation triggers**: 1.0 release; 6+ months without another rename/rewrite; file-watching API ships; Windows signing documented; first real production apps.

## Wails v2/v3 — noted, not pursued

35k★, MIT, Go + native webview (cmdk-compatible). v3 still alpha with no release date; no first-party updater/signing pipeline; smaller maintainer pool.

## SwiftUI — excluded

Excluded by D1 (Windows at v1). For the record: best native feel, Sparkle for updates, but palette ecosystem is thin and every contributor needs a Mac + Xcode.
