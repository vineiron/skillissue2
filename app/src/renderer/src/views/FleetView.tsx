import type { SeverityCounts, SnapshotDto } from '../../../shared/ipc';

const needsAttention = (c: SeverityCounts) => c.error + c.warning > 0;

export function FleetView({
  snapshot,
  onOpenProject,
  onOpenGlobal,
  onOpenPresets,
  onAddProject,
  onRefresh,
}: {
  snapshot: SnapshotDto;
  onOpenProject: (root: string) => void;
  onOpenGlobal: () => void;
  onOpenPresets: () => void;
  onAddProject: () => void;
  onRefresh: () => void;
}) {
  const attention = snapshot.projects.filter((p) => needsAttention(p.counts)).length;
  const unknownTotal = snapshot.findings.filter((f) => f.severity === 'info').length;

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Fleet</h1>
          <p className="rollup">
            {snapshot.projects.length === 0
              ? 'No projects registered yet.'
              : `${attention} of ${snapshot.projects.length} project${snapshot.projects.length === 1 ? '' : 's'} need attention`}
            {unknownTotal > 0 && (
              <span className="rollup-unknown"> · {unknownTotal} unknown/unchecked</span>
            )}
          </p>
        </div>
        <div className="actions">
          <button onClick={onAddProject}>Register project…</button>
          <button onClick={onOpenPresets}>Presets</button>
          <button onClick={onRefresh}>Refresh</button>
        </div>
      </div>

      <div className="cards">
        {snapshot.projects.map((p) => (
          <button key={p.root} className="card" onClick={() => onOpenProject(p.root)}>
            <div className="card-title">{p.name}</div>
            <div className="card-sub" title={p.root}>
              {p.root}
            </div>
            <div className="card-meta">
              <span>
                {p.skills.length} skill{p.skills.length === 1 ? '' : 's'}
              </span>
              <Badges counts={p.counts} />
            </div>
          </button>
        ))}

        <button className="card card-global" onClick={onOpenGlobal}>
          <div className="card-title">Global scope</div>
          <div className="card-sub">user-level skills (~/.agents, ~/.claude, …)</div>
          <div className="card-meta">
            <span>
              {snapshot.global.skills.length} skill{snapshot.global.skills.length === 1 ? '' : 's'}
            </span>
            <Badges counts={snapshot.global.counts} />
          </div>
        </button>
      </div>

      <p className="footnote">
        last scan {new Date(snapshot.generatedAt).toLocaleTimeString()} · staleness{' '}
        {snapshot.stalenessRan ? 'checked (GitHub sources)' : 'not checked'} · unknown ≠ clean
      </p>
    </main>
  );
}

export function Badges({ counts }: { counts: SeverityCounts }) {
  return (
    <span className="badges">
      {counts.error > 0 && <span className="badge badge-error">{counts.error}</span>}
      {counts.warning > 0 && <span className="badge badge-warning">{counts.warning}</span>}
      {counts.info > 0 && <span className="badge badge-info">{counts.info}</span>}
      {counts.error + counts.warning + counts.info === 0 && (
        <span className="badge badge-clean">clean</span>
      )}
    </span>
  );
}
