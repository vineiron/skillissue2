import { describe, expect, it } from 'vitest';
import { parseSkillMd, referencedPaths } from './frontmatter.js';

const md = (fm: string, body = 'Body.') => `---\n${fm}\n---\n${body}`;

describe('parseSkillMd', () => {
  it('parses a valid skill', () => {
    const r = parseSkillMd(md('name: my-skill\ndescription: Does things. Use when X.'));
    expect(r.issues).toEqual([]);
    expect(r.name).toBe('my-skill');
    expect(r.body).toBe('Body.');
  });

  it('flags missing frontmatter', () => {
    const r = parseSkillMd('# just markdown');
    expect(r.issues[0]!.code).toBe('no-frontmatter');
  });

  it('flags invalid YAML without throwing', () => {
    const r = parseSkillMd(md('name: [unclosed'));
    expect(r.issues.some((i) => i.code === 'yaml-error')).toBe(true);
    expect(r.fields).toBeNull();
  });

  it('flags missing name and description', () => {
    const r = parseSkillMd(md('license: MIT'));
    const codes = r.issues.map((i) => i.code);
    expect(codes).toContain('missing-name');
    expect(codes).toContain('missing-description');
  });

  it('flags spec-violating names', () => {
    for (const bad of ['My-Skill', '-lead', 'trail-', 'a--b']) {
      const r = parseSkillMd(md(`name: ${bad}\ndescription: d`));
      expect(r.issues.map((i) => i.code)).toContain('name-format');
    }
  });

  it('preserves unknown fields (spec: runtimes ignore unrecognized keys)', () => {
    const r = parseSkillMd(md('name: ok\ndescription: d\ncontext: fork\nmodel: opus'));
    expect(r.fields!['context']).toBe('fork');
  });
});

describe('referencedPaths', () => {
  it('extracts relative links and images, skips URLs/anchors/absolute', () => {
    const body = [
      '[a](resources/run.sh) ![img](img/x.png) [dup](resources/run.sh)',
      '[url](https://x.com/y) [anchor](#sec) [abs](/etc/passwd) [mail](mailto:a@b.c)',
      '[frag](guide.md#part-2)',
    ].join('\n');
    expect(referencedPaths(body).sort()).toEqual(['guide.md', 'img/x.png', 'resources/run.sh']);
  });
});
