// Skill-folder content hashing — byte-exact port of the `skills` CLI's
// computeSkillFolderHash, golden-verified against a real CLI install
// (.plans/01-spike-computed-hash.md). Do not "improve" the recipe: the value
// must keep matching what disk-path installs record in skills-lock.json.
//
// Recipe: regular files only (symlinks excluded), skip .git/node_modules dirs,
// relative paths /-normalized, sorted with localeCompare (NOT byte order),
// sha256 over concatenated (relPath + content) pairs, hex digest.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

export async function computeSkillFolderHash(skillDir: string): Promise<string> {
  const files: Array<{ relativePath: string; content: Buffer }> = [];
  await collectFiles(skillDir, skillDir, files);
  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file.relativePath);
    hash.update(file.content);
  }
  return hash.digest('hex');
}

async function collectFiles(
  baseDir: string,
  currentDir: string,
  results: Array<{ relativePath: string; content: Buffer }>,
): Promise<void> {
  const entries = await readdir(currentDir, { withFileTypes: true });
  await Promise.all(
    entries.map(async (entry) => {
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '.git' || entry.name === 'node_modules') return;
        await collectFiles(baseDir, fullPath, results);
      } else if (entry.isFile()) {
        const content = await readFile(fullPath);
        results.push({
          relativePath: relative(baseDir, fullPath).split('\\').join('/'),
          content,
        });
      }
    }),
  );
}
