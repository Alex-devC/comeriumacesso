export const shortcutLabels = { F2: 'Novo', F3: 'Pesquisar', F4: 'Salvar', F5: 'Atualizar' } as const;
export type ShortcutKey = keyof typeof shortcutLabels;
export interface ShortcutCommand {
  execute: () => void | Promise<void>;
  allowed: () => boolean;
}
export type ShortcutCommands = Partial<Record<ShortcutKey, ShortcutCommand>>;
export interface ShortcutScope {
  commands: ShortcutCommands;
  active: () => boolean;
  root?: () => HTMLElement | null;
  onError?: (error: unknown) => void;
}

export class ShortcutManager {
  private readonly scopes = new Set<ShortcutScope>();
  private readonly busy = new WeakMap<ShortcutScope, Set<ShortcutKey>>();
  constructor(private readonly document: Document) {}

  register(scope: ShortcutScope): () => void {
    if (!this.scopes.size) this.document.addEventListener('keydown', this.handle);
    this.scopes.add(scope);
    return () => {
      this.scopes.delete(scope);
      if (!this.scopes.size) this.document.removeEventListener('keydown', this.handle);
    };
  }

  private readonly handle = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !(event.key in shortcutLabels)) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="spinbutton"], [data-shortcuts="off"]')) return;
    const dialogs = Array.from(this.document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]'))
      .filter(element => !element.closest('[hidden], [aria-hidden="true"]') && getComputedStyle(element).display !== 'none' && getComputedStyle(element).visibility !== 'hidden');
    const dialog = dialogs.at(-1);
    // Only the most recently registered active scope owns the keyboard.
    const scope = Array.from(this.scopes).reverse().find(item => item.active() && (!dialog || (item.root?.() && dialog.contains(item.root!()))));
    if (!scope) return;
    const key = event.key as ShortcutKey;
    const command = scope.commands[key];
    if (!command || !command.allowed()) return;
    event.preventDefault();
    const busy = this.busy.get(scope) ?? new Set<ShortcutKey>();
    if (busy.has(key)) return;
    busy.add(key); this.busy.set(scope, busy);
    void (async () => {
      try { await command.execute(); }
      catch (error) { scope.onError?.(error); }
      finally { busy.delete(key); }
    })();
  };
}

export const shortcuts = new ShortcutManager(document);
