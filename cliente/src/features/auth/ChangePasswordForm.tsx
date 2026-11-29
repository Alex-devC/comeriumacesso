import { useRef, useState, type FormEvent } from 'react';
import { Icon } from '../../components/ui/Icon';
import { authMessage, changePassword, type Session } from './auth.service';

export function ChangePasswordForm({ session, onChanged, onSessionLost }: { session: Session; onChanged: (password: string) => Promise<void>; onSessionLost: () => void }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const first = useRef<HTMLInputElement>(null);
  const second = useRef<HTMLInputElement>(null);
  const lengthValid = password.length >= 8 && password.length <= 128;
  const different = !!password && password !== session.temporaryPassword;
  const matches = !!confirmation && password === confirmation;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    if (!lengthValid || !different || !matches) { (!lengthValid || !different ? first : second).current?.focus(); return; }
    setPending(true); setMessage('');
    try {
      await changePassword(session, password);
      setPassword(''); setConfirmation('');
      await onChanged(password);
    } catch (error) {
      // A 401 also covers a revoked/reset session. A fresh login safely resolves both cases.
      if (error && typeof error === 'object' && 'status' in error && error.status === 401) onSessionLost();
      else setMessage(authMessage(error));
    } finally { setPending(false); }
  }
  return <form className="login-form first-access-form" aria-label="Definir nova senha" onSubmit={event => { void submit(event); }} noValidate>
    <input type="text" name="username" autoComplete="username" value={session.user.username} readOnly hidden />
    <div className="form-field"><label htmlFor="new-password"><Icon name="lock" />Nova senha</label><div className="password-field"><input ref={first} id="new-password" type={visible ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={e => { setPassword(e.target.value); setMessage(''); }} required maxLength={128} disabled={pending} aria-invalid={submitted && (!lengthValid || !different)} aria-describedby="password-rules" /><button className="password-toggle" type="button" aria-label={visible ? 'Ocultar senhas' : 'Mostrar senhas'} aria-pressed={visible} onClick={() => setVisible(v => !v)}><Icon name={visible ? 'eyeOff' : 'eye'} /></button></div></div>
    <div className="form-field"><label htmlFor="confirm-password"><Icon name="lock" />Confirmar nova senha</label><input ref={second} id="confirm-password" type={visible ? 'text' : 'password'} autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} required maxLength={128} disabled={pending} aria-invalid={submitted && !matches} aria-describedby="password-rules" /></div>
    <ul className="password-rules" id="password-rules" aria-live="polite"><li className={lengthValid ? 'valid' : ''}>{lengthValid ? '✓' : '○'} Entre 8 e 128 caracteres</li><li className={different ? 'valid' : ''}>{different ? '✓' : '○'} Diferente da senha temporária</li><li className={matches ? 'valid' : ''}>{matches ? '✓' : '○'} As duas senhas coincidem</li></ul>
    {submitted && (!lengthValid || !different || !matches) && <p className="field-error" role="alert">Confira os requisitos da nova senha e a confirmação.</p>}
    <button className="primary-button" disabled={pending} aria-busy={pending}>{pending ? 'Alterando senha…' : 'Confirmar nova senha'}<Icon name="arrow" /></button>
    {message && <p className="form-message" role="alert">{message}</p>}
  </form>;
}
