// Agent directory conventions the scanner probes (v1 subset — the canonical
// `.agents/skills` store covers every "universal" agent; these are the agents
// with their OWN directories that receive symlinks/copies). Sources:
// docs/research/agent-skills-ecosystem.md + skills-cli.md. Extensible on
// purpose: agents rebrand and multiply (Windsurf → Devin was 2026's lesson).
import { join } from 'node:path';

export interface LinkAgent {
  id: string;
  displayName: string;
  /** Project-scope skills dir, relative to a container dir. */
  projectDir: string | null;
  /** Global-scope skills dir, relative to the user's home. */
  globalDir: string | null;
}

export const CANONICAL_PROJECT_DIR = join('.agents', 'skills');
export const CANONICAL_GLOBAL_DIR = join('.agents', 'skills'); // relative to home

export const LINK_AGENTS: LinkAgent[] = [
  {
    id: 'claude-code',
    displayName: 'Claude Code',
    projectDir: join('.claude', 'skills'),
    globalDir: join('.claude', 'skills'),
  },
  {
    id: 'github-copilot',
    displayName: 'GitHub Copilot',
    projectDir: join('.github', 'skills'),
    globalDir: null,
  },
  {
    id: 'opencode',
    displayName: 'opencode',
    projectDir: join('.opencode', 'skills'),
    globalDir: join('.config', 'opencode', 'skills'),
  },
  {
    id: 'windsurf',
    displayName: 'Windsurf / Devin Desktop',
    projectDir: join('.windsurf', 'skills'),
    globalDir: null,
  },
  {
    id: 'cursor',
    displayName: 'Cursor',
    projectDir: null, // project scope reads the canonical dir directly
    globalDir: join('.cursor', 'skills'),
  },
  {
    id: 'amp',
    displayName: 'Amp',
    projectDir: null,
    globalDir: join('.config', 'agents', 'skills'),
  },
];

/** Documented shadowing semantics, where known (architecture §3.2 Conflicts). */
export const PRECEDENCE_NOTES: Record<string, string> = {
  'claude-code': 'enterprise > personal (global) > project > bundled — global shadows project',
};
