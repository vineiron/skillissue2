import { useEffect, useState } from 'react';
import type {
  ApplyPresetResponse,
  PresetDto,
  PresetPlanDto,
  SnapshotDto,
} from '../../../shared/ipc';
import { PresetEditor } from './PresetEditor';

type Mode = 'merge' | 'sync';

export function PresetsView({
  snapshot,
  onBack,
  onSnapshot,
}: {
  snapshot: SnapshotDto;
  onBack: () => void;
  onSnapshot: (snap: SnapshotDto) => void;
}) {
  const [presets, setPresets] = useState<PresetDto[]>([]);
  const [editing, setEditing] = useState<PresetDto | 'new' | null>(null);
  const [applying, setApplying] = useState<PresetDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ApplyPresetResponse | null>(null);

  useEffect(() => {
    void window.skillissue2.listPresets().then(setPresets);
  }, []);

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <button className="linklike" onClick={onBack}>
            ← Fleet
          </button>
          <h1>Presets</h1>
          <p className="rollup">
            Named skill bundles you can apply to any project — merge (add only) or sync (also remove
            placements the preset doesn’t want).
          </p>
        </div>
        <div className="actions">
          <button onClick={() => setEditing('new')}>New preset…</button>
        </div>
      </div>

      {presets.length === 0 ? (
        <p className="hint">
          No presets yet. Create one here, or open a project and use “Save as preset”.
        </p>
      ) : (
        <ul className="skill-list">
          {presets.map((p) => (
            <li key={p.name} className="skill-row">
              <div className="skill-head">
                <span className="skill-name">{p.name}</span>
                <span className="placements">
                  <span className="pill">
                    {p.items.length} item{p.items.length === 1 ? '' : 's'}
                  </span>
                </span>
              </div>
              {p.description && <p className="hint-inline">{p.description}</p>}
              <ul className="findings">
                {p.items.map((it, i) => (
                  <li key={i} className="finding">
                    <span className="finding-evidence">
                      {it.skill} ← {it.source} → {it.agents.join(', ')}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="skill-actions">
                <button className="linklike small" onClick={() => setApplying(p)}>
                  apply to project…
                </button>
                <button className="linklike small" onClick={() => setEditing(p)}>
                  edit
                </button>
                <button
                  className="linklike small"
                  onClick={() => {
                    if (!window.confirm(`Delete preset "${p.name}"? (Projects are not touched.)`))
                      return;
                    void window.skillissue2.deletePreset(p.name).then((l) => l && setPresets(l));
                  }}
                >
                  delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <PresetEditor
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(preset) => {
            setEditing(null);
            void window.skillissue2.savePreset(preset).then((l) => l && setPresets(l));
          }}
        />
      )}

      {applying && (
        <ApplyWizard
          preset={applying}
          snapshot={snapshot}
          busy={busy}
          onClose={() => setApplying(null)}
          onApply={async (projectRoot, mode) => {
            setBusy(true);
            try {
              const res = await window.skillissue2.applyPreset({
                preset: applying.name,
                projectRoot,
                mode,
              });
              if (res) {
                setResult(res);
                onSnapshot(res.snapshot);
                setApplying(null);
              }
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {result && (
        <div className="overlay" onClick={() => setResult(null)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <h2>
              Applied “{result.plan.preset}” ({result.plan.mode})
            </h2>
            {result.items.length === 0 ? (
              <p className="hint-inline">Nothing to do — the project already matched.</p>
            ) : (
              <ul className="notes">
                {result.items.map((it, i) => (
                  <li key={i}>
                    {it.verified ? '✓' : '✗'} {it.label}
                    {!it.verified && ` — ${it.notes.join('; ')}`}
                  </li>
                ))}
              </ul>
            )}
            <div className="dialog-actions">
              <button onClick={() => setResult(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function ApplyWizard({
  preset,
  snapshot,
  busy,
  onClose,
  onApply,
}: {
  preset: PresetDto;
  snapshot: SnapshotDto;
  busy: boolean;
  onClose: () => void;
  onApply: (projectRoot: string, mode: Mode) => void;
}) {
  const [projectRoot, setProjectRoot] = useState(snapshot.projects[0]?.root ?? '');
  const [mode, setMode] = useState<Mode>('merge');
  const [plan, setPlan] = useState<PresetPlanDto | null>(null);

  useEffect(() => {
    setPlan(null);
    if (!projectRoot) return;
    void window.skillissue2
      .planPreset({ preset: preset.name, projectRoot, mode })
      .then((p) => setPlan(p));
  }, [preset.name, projectRoot, mode]);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Apply “{preset.name}”</h2>
        <label>
          Target project
          <select value={projectRoot} onChange={(e) => setProjectRoot(e.target.value)}>
            {snapshot.projects.map((p) => (
              <option key={p.root} value={p.root}>
                {p.name} — {p.root}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Mode</legend>
          <label className="agent-check">
            <input type="radio" checked={mode === 'merge'} onChange={() => setMode('merge')} />
            merge — add missing skills, never remove anything
          </label>
          <label className="agent-check">
            <input type="radio" checked={mode === 'sync'} onChange={() => setMode('sync')} />
            sync — also remove placements (for agents this preset manages) that aren’t in it
          </label>
        </fieldset>

        {plan === null ? (
          <p className="hint-inline">planning…</p>
        ) : (
          <div className="plan-preview">
            <h3>Preview</h3>
            {plan.adds.length === 0 && plan.removals.length === 0 && (
              <p className="hint-inline">Nothing to change — project already matches.</p>
            )}
            {plan.adds.map((a, i) => (
              <p key={`a${i}`} className="plan-line plan-add">
                + add {a.skill} from {a.source} → {a.agents.join(', ')}
              </p>
            ))}
            {plan.removals.map((r, i) => (
              <p key={`r${i}`} className="plan-line plan-remove">
                − remove {r.skill} placement ({r.agent})
              </p>
            ))}
            {plan.warnings.map((w, i) => (
              <p key={`w${i}`} className="plan-line plan-warn">
                ⚠ {w}
              </p>
            ))}
            {plan.untouched.length > 0 && (
              <details>
                <summary>{plan.untouched.length} untouched</summary>
                {plan.untouched.map((u, i) => (
                  <p key={i} className="plan-line">
                    · {u.skill} — {u.reason}
                  </p>
                ))}
              </details>
            )}
          </div>
        )}

        <div className="dialog-actions">
          <button onClick={onClose}>Cancel</button>
          <button
            disabled={busy || !plan || (plan.adds.length === 0 && plan.removals.length === 0)}
            onClick={() => onApply(projectRoot, mode)}
          >
            {busy ? 'applying…' : 'Apply'}
          </button>
        </div>
      </div>
    </div>
  );
}
