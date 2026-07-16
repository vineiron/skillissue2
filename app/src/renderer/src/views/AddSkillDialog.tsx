import { useState } from 'react';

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

  const toggleAgent = (a: string) =>
    setAgents((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]));

  const canSubmit = source.trim().length > 0 && agents.length > 0;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Add skill</h2>
        <label>
          Source (owner/repo, GitHub/GitLab URL, or local path)
          <input
            autoFocus
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="vercel-labs/agent-skills"
          />
        </label>
        <label>
          Skill names (comma-separated; empty = all skills in the source)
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
                source.trim(),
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
