import { useRef, useState, type FormEvent } from 'react';
import { Icon } from '../../components/ui/Icon';
import { authMessage, signIn, type Session } from './auth.service';

export function LoginForm({ onAuthenticated }: { onAuthenticated: (session: Session) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const usernameError = submitted && !username.trim();
  const passwordError = submitted && !password;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setMessage('');
    if (!username.trim() || !password) {
      (!username.trim() ? usernameRef : passwordRef).current?.focus();
      return;
    }
    setPending(true);
    try { onAuthenticated(await signIn({ username: username.trim().toLowerCase(), password })); }
    catch (error) {
      setMessage(authMessage(error));
    } finally {
      setPending(false);
      setPassword('');
      setShowPassword(false);
      setSubmitted(false);
    }
  };

  return (
    <form className="login-form" onSubmit={event => { void submit(event); }} noValidate aria-label="Acessar o sistema">
      <div className="form-field">
        <label htmlFor="username"><Icon name="user" />Nome de usuário</label>
        <input ref={usernameRef} id="username" name="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Digite seu usuário" required value={username} onChange={event => { setUsername(event.target.value); setMessage(''); }} aria-invalid={usernameError} aria-describedby={usernameError ? 'username-error' : undefined} />
        {usernameError && <p className="field-error" id="username-error" role="alert">Informe seu nome de usuário.</p>}
      </div>
      <div className="form-field">
        <label htmlFor="password"><Icon name="lock" />Senha</label>
        <div className="password-field">
          <input ref={passwordRef} id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Digite sua senha" required value={password} onChange={event => { setPassword(event.target.value); setMessage(''); }} aria-invalid={passwordError} aria-describedby={passwordError ? 'password-error' : undefined} />
          <button className="password-toggle" type="button" onClick={() => setShowPassword(current => !current)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword} aria-controls="password"><Icon name={showPassword ? 'eyeOff' : 'eye'} /></button>
        </div>
        {passwordError && <p className="field-error" id="password-error" role="alert">Informe sua senha.</p>}
      </div>
      <button type="submit" className="primary-button" disabled={pending} aria-busy={pending}><span>{pending ? 'Acessando…' : 'Acessar o sistema'}</span><Icon name="arrow" /></button>
      {message && <div className="form-message" role="alert"><Icon name="info" /><p>{message}</p></div>}
    </form>
  );
}
