import { StrictMode } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { ShortcutManager, type ShortcutKey } from './shortcut-manager';
import { useShortcuts } from './useShortcuts';

const disposers: (() => void)[] = [];
afterEach(() => { disposers.splice(0).forEach(dispose => dispose()); document.body.replaceChildren(); });
const press = (key: string, target: EventTarget = document, options = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
  target.dispatchEvent(event); return event;
};
it.each<ShortcutKey>(['F2', 'F3', 'F4', 'F5'])('executa %s uma vez e impede comportamento padrão', key => {
  const manager = new ShortcutManager(document), execute = vi.fn();
  disposers.push(manager.register({ commands: { [key]: { execute, allowed: () => true } }, active: () => true }));
  expect(press(key).defaultPrevented).toBe(true); expect(execute).toHaveBeenCalledOnce();
});
it.each(['input', 'textarea', 'select', 'div[contenteditable]', 'div[role=textbox]'])('preserva digitação em %s', selector => {
  const manager = new ShortcutManager(document), execute = vi.fn();
  disposers.push(manager.register({ commands: { F5: { execute, allowed: () => true } }, active: () => true }));
  const target = document.createElement(selector.startsWith('div') ? 'div' : selector);
  if (selector.includes('contenteditable')) target.setAttribute('contenteditable', 'true');
  if (selector.includes('role=')) target.setAttribute('role', 'textbox');
  const child = document.createElement('span'); target.append(child); document.body.append(target);
  expect(press('F5', child).defaultPrevented).toBe(false); expect(execute).not.toHaveBeenCalled();
});
it('respeita tela ativa, permissões, contexto e remoção', () => {
  const manager = new ShortcutManager(document), background = vi.fn(), active = vi.fn(); let allowed = false;
  disposers.push(manager.register({ commands: { F2: { execute: background, allowed: () => true } }, active: () => true }));
  const remove = manager.register({ commands: { F2: { execute: active, allowed: () => allowed } }, active: () => true }); disposers.push(remove);
  press('F2'); expect(active).not.toHaveBeenCalled(); expect(background).not.toHaveBeenCalled();
  allowed = true; press('F2'); expect(active).toHaveBeenCalledOnce();
  remove(); press('F2'); expect(background).toHaveBeenCalledOnce();
});
it('bloqueia tela de fundo enquanto modal está aberto e permite comandos do diálogo', () => {
  const manager = new ShortcutManager(document), background = vi.fn(), modal = vi.fn();
  disposers.push(manager.register({ commands: { F4: { execute: background, allowed: () => true } }, active: () => true }));
  const dialog = document.createElement('div'); dialog.setAttribute('role', 'dialog'); document.body.append(dialog);
  press('F4'); expect(background).not.toHaveBeenCalled();
  disposers.push(manager.register({ commands: { F4: { execute: modal, allowed: () => true } }, active: () => true, root: () => dialog }));
  press('F4'); expect(modal).toHaveBeenCalledOnce(); expect(background).not.toHaveBeenCalled();
});
it('ignora repetição, modificadores, composição, evento tratado e Esc', () => {
  const manager = new ShortcutManager(document), execute = vi.fn();
  disposers.push(manager.register({ commands: { F5: { execute, allowed: () => true } }, active: () => true }));
  for (const option of ['repeat', 'ctrlKey', 'altKey', 'metaKey', 'shiftKey', 'isComposing']) press('F5', document, { [option]: true });
  const handled = new KeyboardEvent('keydown', { key: 'F5', cancelable: true }); handled.preventDefault(); document.dispatchEvent(handled);
  press('Escape'); expect(execute).not.toHaveBeenCalled();
});
it('evita execução concorrente e libera após erro', async () => {
  const manager = new ShortcutManager(document); let fail!: (error: Error) => void;
  const execute = vi.fn(() => new Promise<void>((_, reject) => { fail = reject; })), onError = vi.fn();
  disposers.push(manager.register({ commands: { F4: { execute, allowed: () => true } }, active: () => true, onError }));
  press('F4'); press('F4'); expect(execute).toHaveBeenCalledOnce();
  fail(new Error('test')); await Promise.resolve(); await Promise.resolve();
  expect(onError).toHaveBeenCalledOnce(); press('F4'); expect(execute).toHaveBeenCalledTimes(2);
  fail(new Error('test')); await Promise.resolve();
});
it('hook mantém um listener no StrictMode, atualiza contexto e remove ao desmontar', () => {
  const first = vi.fn(), second = vi.fn();
  function Screen({ execute, active = true }: { execute: () => void; active?: boolean }) { useShortcuts({ F5: { execute, allowed: () => true } }, { active }); return <button>Atualizar</button>; }
  const view = render(<StrictMode><Screen execute={first} /></StrictMode>);
  fireEvent.keyDown(document, { key: 'F5' }); expect(first).toHaveBeenCalledOnce();
  view.rerender(<StrictMode><Screen execute={second} /></StrictMode>);
  fireEvent.keyDown(document, { key: 'F5' }); expect(second).toHaveBeenCalledOnce();
  view.rerender(<StrictMode><Screen execute={second} active={false} /></StrictMode>);
  fireEvent.keyDown(document, { key: 'F5' }); expect(second).toHaveBeenCalledOnce();
  view.unmount(); fireEvent.keyDown(document, { key: 'F5' }); expect(second).toHaveBeenCalledOnce();
});
