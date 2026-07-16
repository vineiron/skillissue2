import { useState } from 'react';
import type { PresetDto, PresetItemDto } from '../../../shared/ipc';
import { parseAddInput } from '../../../shared/parseAddInput';

const AGENT_OPTIONS = ['claude-code', 'codex', 'cursor', 'github-copilot', 'opencode', 'windsurf'];

export function PresetEditor({
  initial,
  onClose,
  onSave,
}: {
  initial: PresetDto | null;
  onClose: () => void;
  onSave: (preset: PresetDto) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [items, setItems] = useState<PresetItemDto[]>(initial?.items ?? []);
  const [source, setSource] = useState('');
  const [skill, setSkill] = useState('');
  const [agents, setAgents] = useState<string[]>(['claude-code']);

  const toggleAgent = (a: string) =>
    setAgents((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]));

  const addItem = () => {
    const parsed = parseAddInput(source);
    const skills = skill
      ? skill
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : parsed.skills;
    if (!parsed.source || skills.length === 0 || agents.length === 0) return;
    setItems((cur) => [
      ...cur,
      ...skills.map((sk) => ({ source: parsed.source, skill: sk, agents: [...agents] })),
    ]);
    setSource('');
    setSkill('');
  };

  const canSave = name.trim().length > 0 && items.length > 0;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2>{initial ? `Edit “${initial.name}”` : 'New preset'}</h2>
        <label>
          Name (required)
          <input
            autoFocus
            value={name}
            disabled={initial !== null}
            onChange={(e) => setName(e.target.value)}
            placeholder="web-team-baseline"
          />
        </label>
        <label>
          Description
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>

        <fieldset>
          <legend>Items ({items.length})</legend>
          {items.map((it, i) => (
            <p key={i} className="plan-line">
              {it.skill} ← {it.source} → {it.agents.join(', ')}{' '}
              <button
                className="linklike small"
                onClick={() => setItems((cur) => cur.filter((_, j) => j !== i))}
              >
                remove
              </button>
            </p>
          ))}
          <label>
            Source
            <input
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="owner/repo — or paste a skills.sh command/link"
            />
          </label>
          <label>
            Skill name(s) (required per item; comma-separated)
            <input value={skill} onChange={(e) => setSkill(e.target.value)} />
          </label>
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
          <div>
            <button onClick={addItem}>Add item</button>
          </div>
        </fieldset>

        <div className="dialog-actions">
          <button onClick={onClose}>Cancel</button>
          <button
            disabled={!canSave}
            onClick={() =>
              onSave({
                name: name.trim(),
                ...(description.trim() ? { description: description.trim() } : {}),
                items,
              })
            }
          >
            Save preset
          </button>
        </div>
      </div>
    </div>
  );
}
