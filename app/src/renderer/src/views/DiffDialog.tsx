import { useEffect, useState } from 'react';
import type { SkillDiffDto } from '../../../shared/ipc';

const STATUS_LABEL: Record<string, string> = {
  modified: 'modified',
  'only-upstream': 'update would ADD',
  'only-local': 'update would REMOVE (or ignore)',
  unchanged: 'unchanged',
  skipped: 'not diffable',
};

export function DiffDialog({
  scopeRoot,
  skillId,
  onClose,
}: {
  scopeRoot: string;
  skillId: string;
  onClose: () => void;
}) {
  const [diff, setDiff] = useState<SkillDiffDto | null | 'loading' | 'error'>('loading');

  useEffect(() => {
    window.skillissue2
      .diffSkill({ scopeRoot, skillId })
      .then((d) => setDiff(d ?? 'error'))
      .catch(() => setDiff('error'));
  }, [scopeRoot, skillId]);

  const changed =
    typeof diff === 'object' && diff !== null
      ? diff.files.filter((f) => f.status !== 'unchanged')
      : [];

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog dialog-wide" onClick={(e) => e.stopPropagation()}>
        <h2>Diff vs upstream — {skillId}</h2>
        {diff === 'loading' && <p className="hint-inline">fetching upstream…</p>}
        {diff === 'error' && (
          <p className="hint-inline" role="alert">
            ⚠ Could not diff — this skill has no GitHub provenance, or the request failed.
          </p>
        )}
        {typeof diff === 'object' && diff !== null && (
          <>
            {diff.unavailable ? (
              <p className="hint-inline" role="alert">
                ⚠ upstream unavailable: {diff.unavailable}
              </p>
            ) : changed.length === 0 ? (
              <p className="hint-inline">✓ identical to upstream ({diff.source})</p>
            ) : (
              <>
                <p className="hint-inline">
                  vs {diff.source} · '+' lines are what an update would bring in, '−' lines are what
                  it would replace
                </p>
                {changed.map((f) => (
                  <details key={f.path} open={f.status === 'modified'}>
                    <summary>
                      <strong>{f.path}</strong> — {STATUS_LABEL[f.status] ?? f.status}
                      {f.note ? ` (${f.note})` : ''}
                    </summary>
                    {f.lines && (
                      <pre className="output diff-block">
                        {f.lines.map((line, i) => (
                          <span
                            key={i}
                            className={
                              line.startsWith('+')
                                ? 'diff-plus'
                                : line.startsWith('-')
                                  ? 'diff-minus'
                                  : undefined
                            }
                          >
                            {line}
                            {'\n'}
                          </span>
                        ))}
                      </pre>
                    )}
                  </details>
                ))}
              </>
            )}
          </>
        )}
        <div className="dialog-actions">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
