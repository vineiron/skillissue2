import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SnapshotDto } from '../../shared/ipc';
import { FleetView } from './views/FleetView';
import { PresetsView } from './views/PresetsView';
import { ScopeView } from './views/ScopeView';
import { Palette, type Command } from './Palette';

export type Route =
  { kind: 'fleet' } | { kind: 'project'; root: string } | { kind: 'global' } | { kind: 'presets' };

export function App() {
  const [snapshot, setSnapshot] = useState<SnapshotDto | null>(null);
  const [route, setRoute] = useState<Route>({ kind: 'fleet' });
  const [busy, setBusy] = useState<string | null>('loading…');
  const [notice, setNotice] = useState<string | null>(null);
  const [update, setUpdate] = useState<{ latest: string; url: string } | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const bridgeOk = 'skillissue2' in window;

  const load = useCallback(async (op: 'get' | 'refresh') => {
    setBusy(op === 'get' ? 'loading…' : 'refreshing…');
    try {
      const snap =
        op === 'get' ? await window.skillissue2.getState() : await window.skillissue2.refresh();
      setSnapshot(snap);
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    if (bridgeOk) void load('get');
  }, [bridgeOk, load]);

  useEffect(() => {
    if (!bridgeOk) return;
    void window.skillissue2.updateCheck().then((u) => u && setUpdate(u));
  }, [bridgeOk]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const addProject = useCallback(async () => {
    const result = await window.skillissue2.addProject();
    if (result.ok) {
      setSnapshot(result.snapshot);
      setNotice(null);
    } else if (result.reason !== 'cancelled') {
      setNotice(result.reason);
    }
  }, []);

  const commands = useMemo<Command[]>(() => {
    const nav: Command[] = [
      { id: 'nav:fleet', label: 'Go to Fleet dashboard', run: () => setRoute({ kind: 'fleet' }) },
      { id: 'nav:global', label: 'Go to Global scope', run: () => setRoute({ kind: 'global' }) },
      { id: 'nav:presets', label: 'Go to Presets', run: () => setRoute({ kind: 'presets' }) },
      ...(snapshot?.projects ?? []).map((p) => ({
        id: `nav:project:${p.root}`,
        label: `Go to project: ${p.name}`,
        detail: p.root,
        run: () => setRoute({ kind: 'project', root: p.root }),
      })),
    ];
    const actions: Command[] = [
      { id: 'act:refresh', label: 'Refresh / run doctor', run: () => void load('refresh') },
      { id: 'act:add-project', label: 'Register a project…', run: () => void addProject() },
    ];
    return [...actions, ...nav];
  }, [snapshot, load, addProject]);

  if (!bridgeOk) {
    return (
      <main className="shell">
        <p role="alert">preload bridge missing — window.skillissue2 is undefined</p>
      </main>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <button className="linklike" onClick={() => setRoute({ kind: 'fleet' })}>
          skillissue2
        </button>
        <span className="topbar-status">{busy ?? ''}</span>
        <span className="topbar-hint">
          <kbd>{navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl+'}K</kbd>
        </span>
      </header>

      {update && (
        <div className="notice">
          v{update.latest} is available —{' '}
          <a href={update.url} target="_blank" rel="noreferrer">
            download from GitHub Releases
          </a>
          <button className="linklike" onClick={() => setUpdate(null)}>
            dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="notice" role="alert">
          {notice}
          <button className="linklike" onClick={() => setNotice(null)}>
            dismiss
          </button>
        </div>
      )}

      {snapshot === null ? (
        <main className="shell">
          <p className="hint">{busy ?? 'loading…'}</p>
        </main>
      ) : route.kind === 'fleet' ? (
        <FleetView
          snapshot={snapshot}
          onOpenProject={(root) => setRoute({ kind: 'project', root })}
          onOpenGlobal={() => setRoute({ kind: 'global' })}
          onOpenPresets={() => setRoute({ kind: 'presets' })}
          onAddProject={() => void addProject()}
          onRefresh={() => void load('refresh')}
        />
      ) : route.kind === 'presets' ? (
        <PresetsView
          snapshot={snapshot}
          onBack={() => setRoute({ kind: 'fleet' })}
          onSnapshot={setSnapshot}
        />
      ) : (
        <ScopeView
          snapshot={snapshot}
          scope={route}
          onBack={() => setRoute({ kind: 'fleet' })}
          onSnapshot={setSnapshot}
          onRemoveProject={async (root) => {
            const snap = await window.skillissue2.removeProject(root);
            if (snap) {
              setSnapshot(snap);
              setRoute({ kind: 'fleet' });
            }
          }}
        />
      )}

      <Palette open={paletteOpen} onOpenChange={setPaletteOpen} commands={commands} />
    </div>
  );
}
