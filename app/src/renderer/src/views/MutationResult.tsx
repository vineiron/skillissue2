import type { MutationReportDto } from '../../../shared/ipc';

export function MutationResult({
  report,
  onClose,
}: {
  report: MutationReportDto;
  onClose: () => void;
}) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2>
          {report.op}:{' '}
          {report.verified ? (
            <span className="ok">verified on disk ✓</span>
          ) : (
            <span className="bad">NOT verified</span>
          )}
        </h2>
        {!report.verified && report.ok && (
          <p className="hint-inline">
            The CLI exited 0, but the disk state doesn’t match the expected outcome — exit codes
            lie; the notes below say what actually happened.
          </p>
        )}
        <ul className="notes">
          {report.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
        {report.outputTail.length > 0 && (
          <details>
            <summary>CLI output (last {report.outputTail.length} lines)</summary>
            <pre className="output">{report.outputTail.join('\n')}</pre>
          </details>
        )}
        <div className="dialog-actions">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
