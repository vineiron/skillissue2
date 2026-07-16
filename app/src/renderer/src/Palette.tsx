import { Command as Cmdk } from 'cmdk';

export interface Command {
  id: string;
  label: string;
  detail?: string;
  run: () => void;
}

export function Palette({
  open,
  onOpenChange,
  commands,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: Command[];
}) {
  return (
    <Cmdk.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command palette"
      className="palette"
    >
      <Cmdk.Input placeholder="Type a command or project name…" autoFocus />
      <Cmdk.List>
        <Cmdk.Empty>No results.</Cmdk.Empty>
        {commands.map((cmd) => (
          <Cmdk.Item
            key={cmd.id}
            value={`${cmd.label} ${cmd.detail ?? ''}`}
            onSelect={() => {
              onOpenChange(false);
              cmd.run();
            }}
          >
            <span>{cmd.label}</span>
            {cmd.detail && <span className="cmd-detail">{cmd.detail}</span>}
          </Cmdk.Item>
        ))}
      </Cmdk.List>
    </Cmdk.Dialog>
  );
}
