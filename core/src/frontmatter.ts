// Strict SKILL.md parsing. Agents fail *silently* on malformed frontmatter
// (the skill loads but can never auto-trigger), so the doctor's job is to
// actually parse and validate — never to trust that "it loads".
import { parse as parseYaml } from 'yaml';

export type FrontmatterIssueCode =
  | 'no-frontmatter'
  | 'yaml-error'
  | 'not-a-map'
  | 'missing-name'
  | 'missing-description'
  | 'name-format'
  | 'description-length';

export interface FrontmatterIssue {
  code: FrontmatterIssueCode;
  message: string;
}

export interface ParsedSkillMd {
  /** Frontmatter fields as parsed (unknown keys preserved); null if unparseable. */
  fields: Record<string, unknown> | null;
  name?: string;
  description?: string;
  issues: FrontmatterIssue[];
  body: string;
}

// Spec (agentskills.io): 1-64 chars, lowercase unicode letters/digits/hyphens,
// no leading/trailing/consecutive hyphens.
const NAME_RE = /^(?!-)(?!.*--)[\p{Ll}\p{N}-]{1,64}$(?<!-)/u;

export function parseSkillMd(content: string): ParsedSkillMd {
  const issues: FrontmatterIssue[] = [];
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) {
    return {
      fields: null,
      issues: [{ code: 'no-frontmatter', message: 'no YAML frontmatter block found' }],
      body: content,
    };
  }
  const body = content.slice(m[0].length);

  let fields: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = parseYaml(m[1]!);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      issues.push({ code: 'not-a-map', message: 'frontmatter is not a YAML mapping' });
    } else {
      fields = parsed as Record<string, unknown>;
    }
  } catch (e) {
    issues.push({ code: 'yaml-error', message: `invalid YAML: ${(e as Error).message}` });
  }

  let name: string | undefined;
  let description: string | undefined;
  if (fields) {
    if (typeof fields['name'] === 'string' && fields['name'].length > 0) {
      name = fields['name'];
      if (!NAME_RE.test(name)) {
        issues.push({
          code: 'name-format',
          message: `name "${name}" violates the spec (lowercase, digits, hyphens; 1-64 chars; no edge/double hyphens)`,
        });
      }
    } else {
      issues.push({ code: 'missing-name', message: 'required field "name" is missing or empty' });
    }
    if (typeof fields['description'] === 'string' && fields['description'].trim().length > 0) {
      description = fields['description'];
      if (description.length > 1024) {
        issues.push({
          code: 'description-length',
          message: `description is ${description.length} chars (spec max 1024)`,
        });
      }
    } else {
      issues.push({
        code: 'missing-description',
        message:
          'required field "description" is missing or empty — the skill can never auto-trigger',
      });
    }
  }

  return { fields, name, description, issues, body };
}

/**
 * Relative file paths referenced from the markdown body (inline links/images).
 * Used by the scanner to flag missing-referenced-file findings.
 */
export function referencedPaths(body: string): string[] {
  const out = new Set<string>();
  const linkRe = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(body))) {
    const target = m[1]!;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(target)) continue; // URLs, anchors, absolute
    out.add(decodeURIComponent(target.split('#')[0]!));
  }
  return [...out].filter((p) => p.length > 0);
}
