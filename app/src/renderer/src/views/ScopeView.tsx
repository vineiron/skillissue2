import { useState } from 'react';
import type { FindingDto, MutationReportDto, SkillDto, SnapshotDto } from '../../../shared/ipc';
import type { Route } from '../App';
import { AddSkillDialog } from './AddSkillDialog';
import { Badges } from './FleetView';
import { DiffDialog } from './DiffDialog';
import { MutationResult } from './MutationResult';

export function ScopeView({
  snapshot,
  scope,
  onBack,
  onRemoveProject,
  onSnapshot,
}: {
  snapshot: SnapshotDto;
  scope: Extract<Route, { kind: 'project' | 'global' }>;
  onBack: () => void;
  onRemoveProject: (root: string) => void;
  onSnapshot: (snap: SnapshotDto) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [report, setReport] = useState<MutationReportDto | null>(null);
  const [diffing, setDiffing] = useState<string | null>(null);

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

  const runMutation = async (
    label: string,
    op: () => Promise<{ report: MutationReportDto; snapshot: SnapshotDto } | null>,
  ) => {
    setBusy(label);
    try {
      const res = await op();
      if (res) {
        setReport(res.report);
        onSnapshot(res.snapshot);
      }
    } finally {
      setBusy(null);
    }
  };

  const updateSkill = (skill: SkillDto) => {
    if (!project) return;
    const risks = skillFindings(skill).filter((f) =>
      ['diverged', 'locally-modified', 'copy-drift'].includes(f.type),
    );
    const warning =
      risks.length > 0
        ? `⚠ REVIEW FIRST — this skill has:\n${risks.map((r) => `• ${r.type}: ${r.evidence}`).join('\n')}\n\nUpdating may clobber local changes.\n\n`
        : '';
    if (!window.confirm(`${warning}Update "${skill.name}" from its source now?`)) return;
    void runMutation(`updating ${skill.name}…`, () =>
      window.skillissue2.updateSkills({ projectRoot: project.root, skills: [skill.name] }),
    );
  };

  const saveAsPreset = () => {
    if (!project) return;
    const name = window.prompt('Preset name:', `${project.name}-baseline`);
    if (!name || !name.trim()) return;
    const items = project.skills
      .filter((s) => !s.alias && s.source)
      .map((s) => ({
        source: s.source!,
        skill: s.name,
        // Placement agents where present; 'codex' represents canonical-only
        // (universal) skills — installing for codex recreates just the
        // canonical folder, no extra links.
        agents:
          s.placements.length > 0 ? [...new Set(s.placements.map((p) => p.agent))] : ['codex'],
      }));
    const skipped = project.skills.filter((s) => !s.alias && !s.source).map((s) => s.name);
    if (items.length === 0) {
      window.alert('No skills with known sources in this project — nothing to save.');
      return;
    }
    if (skipped.length > 0) {
      window.alert(
        `Note: skipped ${skipped.length} skill(s) without install provenance (unknown source): ${skipped.join(', ')}`,
      );
    }
    void window.skillissue2
      .savePreset({ name: name.trim(), description: `Saved from ${project.root}`, items })
      .then(() => window.alert(`Preset "${name.trim()}" saved — find it under Presets.`));
  };

  const removeSkill = (skill: SkillDto) => {
    if (!project) return;
    const placementList =
      skill.placements.map((p) => `• ${p.agent} (${p.kind})`).join('\n') || '• canonical only';
    if (
      !window.confirm(
        `Remove "${skill.name}" for ALL agents?\n\nThis deletes the canonical folder and these placements:\n${placementList}`,
      )
    )
      return;
    void runMutation(`removing ${skill.name}…`, () =>
      window.skillissue2.removeSkill({
        projectRoot: project.root,
        skill: skill.name,
        agents: 'all',
        expectGonePaths: [skill.canonicalPath, ...skill.placements.map((p) => p.path)].filter((p) =>
          p.startsWith(project.root),
        ),
        // Over-removal tripwire (.plans/06): every other skill must survive.
        expectSurvivePaths: skills
          .filter((s) => s.id !== skill.id)
          .map((s) => s.canonicalPath)
          .filter((p) => p.startsWith(project.root)),
      }),
    );
  };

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
          {project && (
            <>
              <button disabled={busy !== null} onClick={() => setAdding(true)}>
                Add skill…
              </button>
              <button disabled={busy !== null} onClick={() => saveAsPreset()}>
                Save as preset…
              </button>
              <button onClick={() => onRemoveProject(project.root)}>Unregister</button>
            </>
          )}
        </div>
      </div>

      {busy && <p className="hint-inline">{busy}</p>}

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
              <div className="skill-actions">
                <button
                  className="linklike small"
                  onClick={() => void window.skillissue2.reveal(skill.canonicalPath)}
                >
                  reveal
                </button>
                {skill.sourceType === 'github' && (
                  <button className="linklike small" onClick={() => setDiffing(skill.id)}>
                    diff vs upstream
                  </button>
                )}
                {project && !skill.alias && (
                  <>
                    <button
                      className="linklike small"
                      disabled={busy !== null}
                      onClick={() => updateSkill(skill)}
                    >
                      update
                    </button>
                    <button
                      className="linklike small"
                      disabled={busy !== null}
                      onClick={() => removeSkill(skill)}
                    >
                      remove
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {scopeFindings.length > 0 && (
        <section>
          <h2>Scope findings</h2>
          {project && scopeFindings.some((f) => f.type === 'orphaned-lock-entry') && (
            <button
              disabled={busy !== null}
              onClick={async () => {
                const res = await window.skillissue2.cleanLockOrphans(project.root);
                if (res) {
                  onSnapshot(res.snapshot);
                  window.alert(
                    res.removed.length > 0
                      ? `Cleaned ${res.removed.length} stale lock entr${res.removed.length === 1 ? 'y' : 'ies'}: ${res.removed.join(', ')}`
                      : 'Nothing to clean — entries were no longer orphaned.',
                  );
                }
              }}
            >
              Clean stale lock entries
            </button>
          )}
          <FindingList findings={scopeFindings} />
        </section>
      )}

      {adding && project && (
        <AddSkillDialog
          onClose={() => setAdding(false)}
          onSubmit={(source, skillNames, agents) => {
            setAdding(false);
            void runMutation(`installing from ${source}…`, () =>
              window.skillissue2.addSkill({
                projectRoot: project.root,
                source,
                skills: skillNames,
                agents,
              }),
            );
          }}
        />
      )}

      {report && <MutationResult report={report} onClose={() => setReport(null)} />}

      {diffing && (
        <DiffDialog
          scopeRoot={project ? project.root : 'global'}
          skillId={diffing}
          onClose={() => setDiffing(null)}
        />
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
