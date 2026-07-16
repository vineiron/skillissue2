import { useState } from 'react';
import { parseAddInput } from '../../../shared/parseAddInput';

const AGENT_OPTIONS = ['claude-code', 'codex', 'cursor', 'github-copilot', 'opencode', 'windsurf'];

export function AddSkillDialog({
  onSubmit,
  onClose,
}: {
  onSubmit: (source: string, skills: string[], agents: string[]) => void;
  onClose: () => void;
}) {
  const [source, setSource] = useState('');
  const [skills, setSkills] = useState('');
  const [agents, setAgents] = useState<string[]>(['claude-code']);
  const [parseNote, setParseNote] = useState<string | null>(null);

  const toggleAgent = (a: string) =>
    setAgents((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]));

  // Paste-tolerance: skills.sh's copy button yields whole commands/links —
  // decompose them into the form's fields instead of shipping them raw.
  const handleSourceChange = (value: string) => {
    if (/\s/.test(value.trim()) || /skills\.sh\//i.test(value)) {
      const parsed = parseAddInput(value);
      if (parsed.source && (parsed.skills.length > 0 || parsed.notes.length > 0)) {
        setSource(parsed.source);
        if (parsed.skills.length > 0) {
          setSkills((cur) => {
            const merged = new Set([
              ...cur
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean),
              ...parsed.skills,
            ]);
            return [...merged].join(', ');
          });
        }
        if (parsed.agents.length > 0) {
          setAgents((cur) => [...new Set([...cur, ...parsed.agents])]);
        }
        setParseNote(parsed.notes.join(' · ') || 'pasted command parsed into fields');
        return;
      }
    }
    setParseNote(null);
    setSource(value);
  };

  const canSubmit = source.trim().length > 0 && !/\s/.test(source.trim()) && agents.length > 0;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Add skill</h2>
        <label>
          Source (required) — owner/repo, GitHub/GitLab URL, local path, or paste a skills.sh
          command/link
          <input
            autoFocus
            value={source}
            onChange={(e) => handleSourceChange(e.target.value)}
            placeholder="vercel-labs/agent-skills — or paste a skills.sh command/link"
          />
        </label>
        {parseNote && <p className="hint-inline">✓ {parseNote}</p>}
        <label>
          Skill names (optional filter) — comma-separated; leave empty to install ALL skills found
          in the source
          <input
            value={skills}
            onChange={(e) => setSkills(e.target.value)}
            placeholder="deploy-to-vercel"
          />
        </label>
        <fieldset>
          <legend>Agents</legend>
          <div className="agent-grid">
            {AGENT_OPTIONS.map((a) => (
              <label key={a} className="agent-check">
                <input
                  type="checkbox"
                  checked={agents.includes(a)}
                  onChange={() => toggleAgent(a)}
                />
                {a}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="hint-inline">
          Review skills before use — they run with full agent permissions.
        </p>
        <div className="dialog-actions">
          <button onClick={onClose}>Cancel</button>
          <button
            disabled={!canSubmit}
            onClick={() =>
              onSubmit(
                parseAddInput(source).source,
                skills
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
                agents,
              )
            }
          >
            Preview handled by CLI — Install
          </button>
        </div>
      </div>
    </div>
  );
}
