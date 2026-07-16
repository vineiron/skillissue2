# skillissue2

A native desktop app for managing AI agent skills across all your projects.

> **Status: pre-alpha — scaffold up, engines in progress.** Decisions-first development; everything is documented as we go.

## Develop

```
pnpm install
pnpm dev        # hardened Electron shell, ⌘K palette
pnpm typecheck && pnpm test && pnpm lint
```

Node ≥20, pnpm ≥10. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Why

Skills (SKILL.md folders that teach coding agents how to work) are exploding, but managing them across many project directories — which projects have which skills, what's outdated, what you've locally patched, what's broken — is manual and error-prone. skillissue2 gives you a fleet view of every project, plus add/remove/update, a read-only doctor, presets, and a command palette.

## Docs

- [Decision log](docs/decisions.md) — every product/tech decision, with status and rationale
- [Architecture & v1 scope](docs/architecture.md) — locked 2026-07-16
- [Build plan](docs/plan.md) — phases from de-risk spikes to v0.1
- Research: [competitive landscape](docs/research/competitive-landscape.md) · [skills CLI internals](docs/research/skills-cli.md) · [agent-skills ecosystem](docs/research/agent-skills-ecosystem.md) · [framework options](docs/research/framework-options.md) · [Tauri vs Electron deep-dive](docs/research/tauri-vs-electron.md) · [t3code lessons](docs/research/t3code-lessons.md)

## License

[MIT](LICENSE)
