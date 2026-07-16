#!/usr/bin/env node
// Spike #2 (plan.md Phase 0): reproduce the `skills` CLI's computedHash byte-for-byte.
// Recipe extracted from vercel-labs/skills src/local-lock.ts @ v1.5.18 (computeSkillFolderHash):
//   - collect regular files recursively (Dirent.isFile() — symlinks are EXCLUDED)
//   - skip directories named .git and node_modules
//   - relativePath with backslashes normalized to '/'
//   - sort by relativePath using String.prototype.localeCompare (NOT byte order)
//   - sha256 over concat of (relativePath, content) per file, no separators; hex digest
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

export async function computeSkillFolderHash(skillDir) {
  const files = [];
  await collectFiles(skillDir, skillDir, files);
  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file.relativePath);
    hash.update(file.content);
  }
  return hash.digest('hex');
}

async function collectFiles(baseDir, currentDir, results) {
  const entries = await readdir(currentDir, { withFileTypes: true });
  await Promise.all(
    entries.map(async (entry) => {
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '.git' || entry.name === 'node_modules') return;
        await collectFiles(baseDir, fullPath, results);
      } else if (entry.isFile()) {
        const content = await readFile(fullPath);
        results.push({ relativePath: relative(baseDir, fullPath).split('\\').join('/'), content });
      }
    }),
  );
}

// CLI: hash.mjs <skillDir> [expectedHash]
const [dir, expected] = process.argv.slice(2);
if (!dir) {
  console.error('usage: hash.mjs <skillDir> [expectedHash]');
  process.exit(2);
}
const actual = await computeSkillFolderHash(dir);
console.log(actual);
if (expected) {
  if (actual === expected) {
    console.log('MATCH');
  } else {
    console.log(`MISMATCH (expected ${expected})`);
    process.exit(1);
  }
}
