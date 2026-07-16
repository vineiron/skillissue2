import { useEffect, useState } from 'react';
import { Palette } from './Palette';

interface Versions {
  app: string;
  core: string;
  electron: string;
}

export function App() {
  const [versions, setVersions] = useState<Versions | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    void window.skillissue2.ping().then(setVersions);
  }, []);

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

  return (
    <main className="shell">
      <h1>skillissue2</h1>
      <p className="hint">
        Press <kbd>{navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl+'}K</kbd> for the command
        palette
      </p>
      {versions && (
        <p className="versions">
          app {versions.app} · core {versions.core} · electron {versions.electron}
        </p>
      )}
      <Palette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </main>
  );
}
