import { useEffect, useState } from 'react';
import type {
  ApplyPresetResponse,
  PresetDto,
  ProjectPlanDto,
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
          onApply={async (projectRoots, mode) => {
            setBusy(true);
            try {
              const res = await window.skillissue2.applyPreset({
                preset: applying.name,
                projectRoots,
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
              Applied across {result.results.length} project{result.results.length === 1 ? '' : 's'}
            </h2>
            {result.results.map((r) => (
              <section key={r.projectRoot}>
                <h3 className="plan-project">{r.projectRoot}</h3>
                {r.items.length === 0 ? (
                  <p className="hint-inline">nothing to do — already matched</p>
                ) : (
                  <ul className="notes">
                    {r.items.map((it, i) => (
                      <li key={i}>
                        {it.verified ? '✓' : '✗'} {it.label}
                        {!it.verified && ` — ${it.notes.join('; ')}`}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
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
  onApply: (projectRoots: string[], mode: Mode) => void;
}) {
  const [selected, setSelected] = useState<string[]>(
    snapshot.projects[0] ? [snapshot.projects[0].root] : [],
  );
  const [mode, setMode] = useState<Mode>('merge');
  const [plans, setPlans] = useState<ProjectPlanDto[] | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const toggle = (root: string) =>
    setSelected((cur) => (cur.includes(root) ? cur.filter((r) => r !== root) : [...cur, root]));

  useEffect(() => {
    setPlans(null);
    setPlanError(null);
    if (selected.length === 0) return;
    window.skillissue2
      .planPreset({ preset: preset.name, projectRoots: selected, mode })
      .then((p) => {
        if (p === null) {
          // Never a silent spinner: null = the main process rejected the
          // request (most likely a stale dev main after an update).
          setPlanError(
            'Planning failed — the main process rejected the request. If you updated the app, fully restart it (quit + pnpm dev); also check the target projects are still registered.',
          );
        } else {
          setPlans(p);
        }
      })
      .catch((e: unknown) => setPlanError(`Planning crashed: ${String(e)}`));
  }, [preset.name, selected, mode]);

  const totalChanges = (plans ?? []).reduce(
    (n, p) => n + p.plan.adds.length + p.plan.removals.length,
    0,
  );

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Apply “{preset.name}”</h2>
        <fieldset>
          <legend>Target projects ({selected.length} selected)</legend>
          <div className="agent-grid">
            {snapshot.projects.map((p) => (
              <label key={p.root} className="agent-check" title={p.root}>
                <input
                  type="checkbox"
                  checked={selected.includes(p.root)}
                  onChange={() => toggle(p.root)}
                />
                {p.name}
              </label>
            ))}
          </div>
        </fieldset>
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

        {selected.length === 0 ? (
          <p className="hint-inline">select at least one project</p>
        ) : planError !== null ? (
          <p className="hint-inline" role="alert">
            ⚠ {planError}
          </p>
        ) : plans === null ? (
          <p className="hint-inline">planning…</p>
        ) : (
          <div className="plan-preview">
            <h3>
              Preview — {totalChanges} change{totalChanges === 1 ? '' : 's'} across {plans.length}{' '}
              project{plans.length === 1 ? '' : 's'}
            </h3>
            {plans.map((pp) => (
              <section key={pp.projectRoot}>
                <h4 className="plan-project">{pp.projectRoot}</h4>
                {pp.plan.adds.length === 0 && pp.plan.removals.length === 0 && (
                  <p className="hint-inline">nothing to change — already matches</p>
                )}
                {pp.plan.adds.map((a, i) => (
                  <p key={`a${i}`} className="plan-line plan-add">
                    + add {a.skill} from {a.source} → {a.agents.join(', ')}
                  </p>
                ))}
                {pp.plan.removals.map((r, i) => (
                  <p key={`r${i}`} className="plan-line plan-remove">
                    − remove {r.skill} placement ({r.agent})
                  </p>
                ))}
                {pp.plan.warnings.map((w, i) => (
                  <p key={`w${i}`} className="plan-line plan-warn">
                    ⚠ {w}
                  </p>
                ))}
                {pp.plan.untouched.length > 0 && (
                  <details>
                    <summary>{pp.plan.untouched.length} untouched</summary>
                    {pp.plan.untouched.map((u, i) => (
                      <p key={i} className="plan-line">
                        · {u.skill} — {u.reason}
                      </p>
                    ))}
                  </details>
                )}
              </section>
            ))}
          </div>
        )}

        <div className="dialog-actions">
          <button onClick={onClose}>Cancel</button>
          <button
            disabled={busy || !plans || totalChanges === 0}
            onClick={() => onApply(selected, mode)}
          >
            {busy
              ? 'applying…'
              : `Apply to ${selected.length} project${selected.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
