import type { FindingDto, SkillDto, SnapshotDto } from '../../../shared/ipc';
import type { Route } from '../App';
import { Badges } from './FleetView';

export function ScopeView({
  snapshot,
  scope,
  onBack,
  onRemoveProject,
}: {
  snapshot: SnapshotDto;
  scope: Extract<Route, { kind: 'project' | 'global' }>;
  onBack: () => void;
  onRemoveProject: (root: string) => void;
}) {
  const project =
    scope.kind === 'project' ? snapshot.projects.find((p) => p.root === scope.root) : undefined;
  if (scope.kind === 'project' && !project) {
    return (
      <main className="page">
        <button className="linklike" onClick={onBack}>
          ← Fleet
        </button>
        <p role="alert">Project not found in the current snapshot.</p>
      </main>
    );
  }

  const skills = project ? project.skills : snapshot.global.skills;
  const counts = project ? project.counts : snapshot.global.counts;
  const findings = snapshot.findings.filter((f) =>
    project ? f.project === project.root : f.project === undefined,
  );
  const skillFindings = (skill: SkillDto) => findings.filter((f) => f.skill === skill.id);
  const scopeFindings = findings.filter((f) => !skills.some((s) => s.id === f.skill));

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <button className="linklike" onClick={onBack}>
            ← Fleet
          </button>
          <h1>{project ? project.name : 'Global scope'}</h1>
          {project && (
            <p className="card-sub" title={project.root}>
              {project.root}
            </p>
          )}
          {project?.repoRootHint && (
            <p className="hint-inline">
              this folder sits inside a larger repo ({project.repoRoot}) — you may want to register
              the root instead
            </p>
          )}
        </div>
        <div className="actions">
          <Badges counts={counts} />
          {project && <button onClick={() => onRemoveProject(project.root)}>Unregister</button>}
        </div>
      </div>

      {skills.length === 0 ? (
        <p className="hint">No skills found in this scope.</p>
      ) : (
        <ul className="skill-list">
          {skills.map((skill) => (
            <li key={skill.id} className="skill-row">
              <div className="skill-head">
                <span className="skill-name">{skill.alias ?? skill.name}</span>
                <span className="placements">
                  {skill.placements.length === 0 ? (
                    <span className="pill pill-universal">universal</span>
                  ) : (
                    skill.placements.map((pl) => (
                      <span key={`${pl.agent}:${pl.kind}`} className={`pill pill-${pl.kind}`}>
                        {pl.agent} · {pl.kind}
                      </span>
                    ))
                  )}
                  {skill.source && (
                    <span className="pill pill-source" title={skill.sourceType}>
                      {skill.source}
                    </span>
                  )}
                </span>
              </div>
              <FindingList findings={skillFindings(skill)} />
            </li>
          ))}
        </ul>
      )}

      {scopeFindings.length > 0 && (
        <section>
          <h2>Scope findings</h2>
          <FindingList findings={scopeFindings} />
        </section>
      )}
    </main>
  );
}

function FindingList({ findings }: { findings: FindingDto[] }) {
  if (findings.length === 0) return null;
  return (
    <ul className="findings">
      {findings.map((f, i) => (
        <li key={i} className={`finding finding-${f.severity}`}>
          <span className="finding-type">
            {f.type}
            {f.agent ? ` (${f.agent})` : ''}
          </span>
          <span className="finding-evidence">{f.evidence}</span>
          {f.suggestedAction && <span className="finding-action">→ {f.suggestedAction}</span>}
        </li>
      ))}
    </ul>
  );
}
