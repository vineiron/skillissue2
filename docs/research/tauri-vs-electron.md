# Tauri 2 vs Electron — Deep-Dive (2026-07-16)

Head-to-head against skillissue2's five hard requirements. Method: three research agents (Tauri internals, Electron internals, field evidence — including cloning all four Tauri competitors), then two adversarial advocates arguing opposite sides from the pooled findings. All claims verified against official docs, plugin source, and GitHub issues.

**Verdict: Electron, by fit with our locked decisions — reversing the earlier surface-level Tauri lean.** Reasoning at the bottom; the evidence first.

---

## Requirement 1 — Spawn + stream `npx skills` (D9, the Mutator: our load-bearing integration)

**Tauri:** plugin-shell streaming is line-oriented only — no raw mode ([plugins-workspace#3090](https://github.com/tauri-apps/plugins-workspace/issues/3090) unimplemented), and a confirmed open bug withholds output written without a trailing newline ([#1632](https://github.com/tauri-apps/plugins-workspace/issues/1632)) — spinners/prompts stall the stream. Worse on Windows: `spawn()` intermittently hangs **in production builds only**, closed as *not-planned* with no root cause ([tauri#11513](https://github.com/tauri-apps/tauri/issues/11513)); `kill()` can report success while the child keeps running ([#4949](https://github.com/tauri-apps/tauri/issues/4949)) — cancel/timeout needs app-level watchdogs. Spawning `npx` itself needs a `cmd /C` wrapper on Windows (Rust's `Command` ignores PATHEXT) on top of Node's own CVE-2024-27980 `.cmd` mitigation — a compound nobody has documented for Tauri specifically. The safer Tauri path is bypassing the JS plugin entirely and hand-rolling spawn/stream in Rust (`std::process` + Channel events) — which is exactly what the one competitor that shells out (to git) does.
**Electron:** the CLI's host runtime *is* the app's runtime. `child_process` is the most battle-tested subprocess API in desktop; the Windows `.cmd` quirk is a single well-solved problem (`shell:true`/cross-spawn).
**Field:** zero precedent for wrapping a Node CLI from Tauri in this category (all four competitors reimplemented in Rust instead of wrapping); meanwhile **OpenCode Desktop migrated Tauri → Electron in 2026 specifically because its Node CLI subprocess was unreliable "particularly on Windows"**, and DoltHub stayed on Electron for the same reason. → **Electron, clearly.**

## Requirement 2 — Hash hundreds of skill folders (Scanner/Doctor)

**Tauri:** a core maintainer confirms JS↔Rust IPC is "pretty slow" for many small calls (~100× slower than browser FS API per user benchmark) — so the scanner hot path must be a custom Rust `#[tauri::command]`. Bounded, well-precedented (all four competitors do exactly this)… but it **splits our "headless TypeScript core" into TS + Rust implementations**.
**Electron:** the whole scanner stays plain Node `fs`+`crypto` in one TS package; `worker_threads` keeps it off the UI thread. → **Electron preserves the architecture as written; Tauri rewrites its hot path in Rust.**
Shared lesson either way: a competitor shipped an 8s startup freeze by scanning synchronously in the startup hook (their PR #285 fixed it: background + single-pass walk) — our scanner must be async-from-day-one.

## Requirement 3 — File watching (post-v1)

Both fine (notify crate vs chokidar/@parcel/watcher; chokidar has a Windows handle-exhaustion footgun at silly depths). → **Wash.**

## Requirement 4 — Auto-update while unsigned (D14 × D16)

**The sharpest framework asymmetry — in Tauri's favor, but weaker than it looks.** Electron/Squirrel.Mac **hard-requires** Apple Developer ID signing for macOS auto-update (official docs; no override; the self-signed-cert workaround is unverified folklore). Tauri's updater signs with its own free Ed25519 key, independent of OS signing. *However*: Tauri's macOS apply mechanics have multiple open/dup-closed bugs independent of signing (temp-dir unpacking, archive-entry skipping producing corrupted .apps — [plugins-workspace#2455](https://github.com/tauri-apps/plugins-workspace/issues/2455), [tauri#8372](https://github.com/tauri-apps/tauri/issues/8372)); nothing clears Gatekeeper quarantine on an updated unsigned .app; and a shipped Tauri competitor currently has **no working in-app auto-update at all** (xingkongliang #313) despite configuring the updater. → **Tauri's advantage is real in mechanism, unproven in practice.** On either framework, v1's realistic update UX is the "new release available → GitHub Releases" prompt our architecture already designated as fallback. Once real signing lands (already planned in D14), the frameworks reach parity — and Electron's updater is the more battle-tested one at that point.

## Requirement 5 — Permission model & arbitrary user dirs

**Tauri:** confirmed nasty bug: a folder name containing an unmatched square bracket doesn't just fail — it **corrupts the fs scope state for other valid paths**, persisted to disk, recoverable only by deleting the persisted-scope file ([tauri#11705](https://github.com/tauri-apps/tauri/issues/11705)/[#11708](https://github.com/tauri-apps/tauri/issues/11708)). We scan arbitrary user-named folders at fleet scale — this class of bug doesn't exist on Electron (no scope abstraction). A live competitor also shipped every install broken by an empty-capabilities fs-scope mistake (skills-manage #49). Mitigable (do scanning in Rust `std::fs`, bypassing the JS scope layer) — but that's more Rust-core again. Arg validators for dynamic CLI args reduce to `\S+` regexes (no real defense) and the Windows `cmd /C` wrapper reopens quoting risk.
**Electron:** no permission model to corrupt; the flip side is we build our own IPC discipline — a bounded, well-documented recipe (contextIsolation + sandbox + contextBridge allowlist + fuses). → **Electron, for this workload.**

## Cross-cutting

- **Rendering**: Electron = one Chromium everywhere. Tauri = WKWebView + WebView2 with confirmed platform-divergent bugs (Tailwind not applying on macOS builds [tauri#14219], font fallback issues, palette-relevant macOS quirks — Cmd+C/V dead without hand-building a native Edit menu; Electron ships one by default). → Electron.
- **Footprint**: installers 45–115MB (Electron, tuned) vs 2–10MB (Tauri); **idle RAM is near-parity** once measured correctly (USS/PSS — [tauri#5889](https://github.com/tauri-apps/tauri/issues/5889); the "2× RAM" folklore is methodology error). → Tauri, but mildly.
- **Maintenance**: Electron majors every 8 weeks (3 supported lines → forced bump every ~2–5 months) + electron-builder is volunteer-maintained (Forge is the official fallback). Tauri core is stable since Oct 2024, but its *plugin* layer keeps churning, and paid maintenance concentrates in one sponsor (CrabNebula, ~2,870 hrs/yr). → Electron's cost is **calendar-shaped**; Tauri's is **unknown-shaped** (open bugs in our hot path). For a small OSS team, schedulable beats unknown.
- **Contributors (D13)**: Electron = `npm install && npm start`. Tauri = Rust toolchain + platform deps for *every* contributor, even UI-only PRs (3 of 4 competitors' CONTRIBUTING.md confirm) — though outsiders demonstrably do land Rust PRs in the biggest competitor. → Electron.
- **Category precedent**: all four competitors are Tauri and ship successfully — but they got there by *reimplementing everything in Rust instead of wrapping the CLI*, i.e. by not building our D9 architecture. Their choice validates Tauri for **their** design, not ours.
- **CI**: free unlimited GH-hosted mac+win runners for public repos; no cross-compilation either way. → Wash.

## Framework-neutral findings that raise D14's cost (both frameworks equally)

1. **macOS Sequoia removed right-click-open** (since 15.1): unsigned apps require System Settings → Privacy & Security → "Open Anyway" + password, within ~1h of the blocked attempt.
2. **Apple Silicon requires at least ad-hoc codesigning** (`codesign --sign -`, free, no Apple ID) or the app reports "damaged" — a competitor shipped this bug; must be a build-pipeline step from day one.
3. **Windows SmartScreen reputation resets on every unsigned release** (hash-keyed) — an auto-updating unsigned app warns on *every* update, forever; **Smart App Control** on clean Win11 installs hard-blocks unsigned exes with no override button.
→ Practical consequence: the unsigned window should be **short**, and early signing (Apple $99/yr + Azure Trusted Signing ~$10/mo) is worth budgeting sooner than D14 assumed. Once signed, Tauri's one sharp advantage evaporates entirely.

## Verdict

**Electron** — because our locked decisions choose it:
- **D9 (wrap `npx skills`)** is precisely the workload where Tauri has confirmed, unresolved Windows bugs and zero category precedent, and where Electron has direct 2026 migration precedent in its favor. This is the app's heart; it must not sit on a framework surface whose bugs are closed "not-planned".
- **The headless-TS-core architecture (§7)** survives intact on Electron; on Tauri the scanner/hasher/subprocess hot paths all move to Rust — a second implementation language in the core, a higher contributor floor (against D13), and the JS-facing plugin layer avoided anyway (which is Tauri minus most of its convenience).
- **Tauri's one decisive advantage (unsigned auto-update) is unproven in practice** and neutralized by our own v1 fallback plan plus the now-clear case for signing early.
- Electron's real costs — installer size, the 8-week treadmill, SmartScreen-until-signed — are visible, bounded, and schedulable.

Tauri remains the right call for an app that *doesn't* wrap a Node CLI and *wants* a Rust core — which is exactly what our competitors built. It's not what we decided to build.
