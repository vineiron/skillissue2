# Spike #2 — `computedHash` golden test (plan.md Phase 0.2)

Date: 2026-07-16 · CLI pinned: `skills@1.5.18` · Status: **GO, with one architecture correction**

## Goal

Verify we can reproduce the `skills` CLI's project-lock `computedHash` byte-for-byte, so the doctor can use it as a local-modification baseline (architecture §3.2 tier 4, §8.1).

## What we did

1. Extracted the recipe from `src/local-lock.ts` (`computeSkillFolderHash`).
2. Reimplemented it in `spikes/computed-hash/hash.mjs`.
3. Installed `deploy-to-vercel` from `vercel-labs/agent-skills` three ways with the real CLI (default, `#main` ref, local-clone source) and compared hashes.

## The recipe (verified)

- Collect **regular files** recursively — `Dirent.isFile()`, so **symlinked files are excluded**; directories named `.git`/`node_modules` are skipped.
- Relative paths with `\` → `/` normalization.
- Sort by **`localeCompare`** — *not* byte order (`"a" < "B"` here; a naive byte sort produces wrong hashes on mixed-case names).
- `sha256(relPath₁ + content₁ + relPath₂ + content₂ + …)`, no separators, hex digest.

## Golden results

| Install path | Lock `computedHash` | Our hash of installed folder | Match |
|---|---|---|---|
| Default (`owner/repo`) → **blob fast-path** | `03e0eaaa…` (= skills.sh API `hash` verbatim) | `0a800bb0…` | ❌ by design |
| `owner/repo#main` → **still blob path** | `03e0eaaa…` | `0a800bb0…` | ❌ by design |
| Local clone → **disk path** | `d2b5bcc7…` | `d2b5bcc7…` | ✅ **byte-exact** |

## The surprise (why the ❌s are "by design")

`src/add.ts` records `computedHash` from **two different sources**:

```ts
// For blob skills, use the snapshot hash; for disk skills, compute from files
const computedHash = blobResult && 'snapshotHash' in skill
  ? (skill as BlobSkill).snapshotHash          // server-side, opaque recipe
  : await computeSkillFolderHash(skill.path);  // the local recipe we verified
```

- **Blob installs** (the common case — plain `owner/repo`, even with `#ref`): the lock stores the skills.sh server's `snapshotHash`. It matches neither the installed files nor the upstream folder under the CLI's own local recipe — the server recipe is opaque.
- **Disk installs**: the lock stores the local recipe → reproducible (verified).
- Bonus finding: the two paths install **different file sets** for the same skill — blob shipped 3 files, disk shipped 4 (upstream's stray `Archive.zip` included). Same skill, two installers, different bytes on disk.

## Architecture consequence (correction to §3.2)

Tier-4 baselines ("project-lock `computedHash` as content baseline") are only valid for disk-path installs. The safe decision procedure, which can never produce a false "locally modified":

1. Compute our hash of the installed folder.
2. If it **equals** the lock's `computedHash` → confirmed clean → adopt as sidecar baseline (disk-path case).
3. If it **differs** → *inconclusive* (blob-install is indistinguishable from a local edit) → `baseline-unknown` + snapshot-now, exactly like tier 5. Never report "locally modified" from a lock-hash mismatch alone.

Lock hashes remain fully usable as **opaque change tokens** for reconciliation (§3.2 rule 2) — that design survives unchanged.

## Also learned

- The CLI auto-detects agent-driven invocation and goes non-interactive (good omen for the Mutator; spike #1 should confirm on Windows).
- Project-lock entries in the wild can be leaner than documented (no `ref`/`sourceUrl` on the default path) — defensive reading confirmed necessary.
- `DISABLE_TELEMETRY=1` honored; `npx -y skills@1.5.18` pin works cleanly.
