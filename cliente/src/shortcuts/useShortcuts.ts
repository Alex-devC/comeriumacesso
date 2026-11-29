import { useEffect } from 'react';
import { shortcuts, type ShortcutCommands } from './shortcut-manager';

export function useShortcuts(commands: ShortcutCommands, options: { active?: boolean; root?: () => HTMLElement | null; onError?: (error: unknown) => void } = {}) {
  const { active = true, root, onError } = options;
  useEffect(() => shortcuts.register({ commands, active: () => active, root, onError }), [commands, active, root, onError]);
}
