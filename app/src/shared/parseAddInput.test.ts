import { describe, expect, it } from 'vitest';
import { parseAddInput } from './parseAddInput.js';

describe('parseAddInput', () => {
  it('passes plain sources through untouched', () => {
    expect(parseAddInput('mattpocock/skills')).toMatchObject({
      source: 'mattpocock/skills',
      skills: [],
    });
    expect(parseAddInput('https://github.com/o/r')).toMatchObject({
      source: 'https://github.com/o/r',
    });
  });

  it('parses the exact skills.sh copy-button command (the dogfood bug)', () => {
    const r = parseAddInput('npx skills add mattpocock/skills --skill grill-me');
    expect(r.source).toBe('mattpocock/skills');
    expect(r.skills).toEqual(['grill-me']);
  });

  it('handles -s shorthand, multiple flags, and comma lists', () => {
    const r = parseAddInput('skills add o/r -s a,b --skill c -a claude-code -y');
    expect(r.source).toBe('o/r');
    expect(r.skills).toEqual(['a', 'b', 'c']);
    expect(r.agents).toEqual(['claude-code']);
  });

  it('parses skills.sh page links', () => {
    const r = parseAddInput('https://skills.sh/mattpocock/skills/grill-me');
    expect(r.source).toBe('mattpocock/skills');
    expect(r.skills).toEqual(['grill-me']);
  });

  it('notes ignored --global and unknown flags instead of failing', () => {
    const r = parseAddInput('npx skills add o/r -g --mystery');
    expect(r.source).toBe('o/r');
    expect(r.notes.join(' ')).toMatch(/--global ignored/);
    expect(r.notes.join(' ')).toMatch(/--mystery/);
  });

  it('never lets whitespace survive into the source', () => {
    const r = parseAddInput('  o/r   extra-arg  ');
    expect(r.source).toBe('o/r');
    expect(/\s/.test(r.source)).toBe(false);
  });
});
