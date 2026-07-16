// Paste-tolerant parsing for the Add-skill source field. skills.sh's copy
// button yields full commands ("npx skills add owner/repo --skill name") and
// users also paste skills.sh page links — both must decompose into
// source + skills + agents instead of being sent to the CLI as one string.
// Pure module (no node imports) so it runs in the sandboxed renderer.

export interface ParsedAddInput {
  source: string;
  skills: string[];
  agents: string[];
  notes: string[];
}

const VALUE_FLAGS = new Set(['--skill', '-s', '--agent', '-a', '--metadata', '--subagent']);
const DROP_FLAGS = new Set(['-y', '--yes', '--copy', '--all', '--full-depth', '-l', '--list']);

export function parseAddInput(raw: string): ParsedAddInput {
  const notes: string[] = [];
  const skills: string[] = [];
  const agents: string[] = [];
  let text = raw.trim();

  // skills.sh page link: https://skills.sh/<owner>/<repo>/<skill-slug>
  const link = text.match(
    /^https?:\/\/(?:www\.)?skills\.sh\/([^/\s]+)\/([^/\s]+)(?:\/([^/\s?#]+))?/i,
  );
  if (link) {
    if (link[3]) skills.push(link[3]);
    notes.push('parsed skills.sh link');
    return { source: `${link[1]}/${link[2]}`, skills, agents, notes };
  }

  // Full command paste: strip the "npx skills add" / "skills install" prefix.
  const stripped = text.replace(
    /^(?:npx\s+(?:-y\s+)?)?skills(?:@[\w.^~-]+)?\s+(?:add|install|i|a)\s+/i,
    '',
  );
  if (stripped !== text) {
    notes.push('parsed pasted install command');
    text = stripped;
  }

  const tokens = text
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => t.replace(/^['"]|['"]$/g, ''));

  let source = '';
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t === '--skill' || t === '-s') {
      const v = tokens[++i];
      if (v && v !== '*') skills.push(...splitList(v));
    } else if (t === '--agent' || t === '-a') {
      const v = tokens[++i];
      if (v && v !== '*') agents.push(...splitList(v));
    } else if (DROP_FLAGS.has(t)) {
      // irrelevant in the app context
    } else if (t === '-g' || t === '--global') {
      notes.push('--global ignored — the install targets the selected project');
    } else if (t.startsWith('-')) {
      notes.push(`ignored flag ${t}`);
      if (VALUE_FLAGS.has(t)) i++;
    } else if (!source) {
      source = t;
    } else {
      notes.push(`ignored extra argument "${t}"`);
    }
  }

  return { source, skills, agents, notes };
}

const splitList = (v: string) =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
