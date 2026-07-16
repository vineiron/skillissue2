# Security Policy

skillissue2 reads and writes files across your project directories and spawns the `skills` CLI — security reports are taken seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private vulnerability reporting: [Security → Report a vulnerability](https://github.com/vineiron/skillissue2/security/advisories/new) on this repository.

You'll get an acknowledgment within a few days. Please include reproduction steps and affected version/commit.

## Scope notes

- The app never sends telemetry; the only network calls are GitHub API staleness checks and skill installs you trigger.
- Skills themselves are third-party content — installing one is installing software. The app's diff-before-apply and provenance display exist to help you audit, but they're not a sandbox. Report anything that lets skill _content_ escalate into app-level execution.
