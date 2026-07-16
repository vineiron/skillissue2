import { Command } from 'cmdk';

// Placeholder command registry — Phase 3 replaces this with the real
// palette command registry (architecture §3.5). The point of wiring cmdk
// in the scaffold is proving the core interaction on both OS webviews.
const COMMANDS = [
  { id: 'projects.add', label: 'Add project…' },
  { id: 'doctor.run', label: 'Run doctor' },
  { id: 'app.refresh', label: 'Refresh' },
];

export function Palette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command palette"
      className="palette"
    >
      <Command.Input placeholder="Type a command…" autoFocus />
      <Command.List>
        <Command.Empty>No results.</Command.Empty>
        {COMMANDS.map((cmd) => (
          <Command.Item key={cmd.id} value={cmd.label} onSelect={() => onOpenChange(false)}>
            {cmd.label}
          </Command.Item>
        ))}
      </Command.List>
    </Command.Dialog>
  );
}
