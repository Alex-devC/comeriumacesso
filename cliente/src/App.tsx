import { useCallback, useEffect, useState } from 'react';
import { InstitutionalPanel } from './components/layout/InstitutionalPanel';
import { ConnectivityStatus } from './components/ui/ConnectivityStatus';
import { Icon } from './components/ui/Icon';
import { LoginForm } from './features/auth/LoginForm';
import { useConnectivity } from './hooks/useConnectivity';
import { useTheme } from './hooks/useTheme';
import { ChangePasswordForm } from './features/auth/ChangePasswordForm';
import { ContextPicker } from './features/auth/ContextPicker';
import { authMessage, currentUser, signIn, signOut, type Session, type OrganizationContext } from './features/auth/auth.service';
import { Dashboard } from './features/dashboard/Dashboard';
import { HttpError } from './services/http';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [connectionRevision, setConnectionRevision] = useState(0);
  const connection = useConnectivity(connectionRevision);
  const [session, setSession] = useState<Session | null>(null);
  const [context, setContext] = useState<OrganizationContext | null>(null);
  const [notice, setNotice] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const sessionLost = useCallback(() => { setSession(null); setContext(null); setNotice('Sua sessão terminou. Entre novamente para continuar.'); }, []);
  const firstAccess = !!session?.user.must_change_password;
  const needsContext = !!session && !firstAccess && !session.user.is_platform_admin && !context;
  const route = !session ? '/login' : firstAccess ? '/primeiro-acesso' : needsContext ? '/contexto' : '/inicio';
  useEffect(() => {
    const protect = () => { if (window.location.hash !== `#${route}`) window.history.replaceState(null, '', `#${route}`); };
    protect(); window.addEventListener('hashchange', protect); window.addEventListener('popstate', protect);
    return () => { window.removeEventListener('hashchange', protect); window.removeEventListener('popstate', protect); };
  }, [route]);
  useEffect(() => {
    if (!session) return;
    let active = true;
    const expire = window.setTimeout(sessionLost, Math.max(0, session.expiresAt - Date.now()));
    async function check() {
      try {
        const user = await currentUser(session!.token, context ?? undefined);
        if (!active) return;
        if (user.must_change_password !== session!.user.must_change_password || user.is_platform_admin !== session!.user.is_platform_admin) sessionLost();
      } catch (error) { if (active) { if (error instanceof HttpError && error.status === 401) sessionLost(); else if (error instanceof HttpError && error.status === 403) { setContext(null); setNotice(authMessage(error)); } else setNotice(authMessage(error)); } }
    }
    const interval = window.setInterval(() => { void check(); }, 30_000);
    const focus = () => { void check(); };
    window.addEventListener('focus', focus);
    return () => { active = false; clearTimeout(expire); clearInterval(interval); window.removeEventListener('focus', focus); };
  }, [session, context, sessionLost]);
  const authenticated = (next: Session) => { setContext(null); setNotice(''); setSession(next); };
  async function logout() {
    if (!session || loggingOut) return;
    setLoggingOut(true);
    try { await signOut(session.token); setSession(null); setContext(null); setNotice('Sessão encerrada.'); }
    catch (error) { if (error instanceof HttpError && error.status === 401) sessionLost(); else setNotice('Não foi possível encerrar a sessão no servidor. Tente sair novamente.'); }
    finally { setLoggingOut(false); }
  }
  async function passwordChanged(password: string) {
    if (!session) return;
    const username = session.user.username;
    setSession(null); setContext(null);
    try { authenticated(await signIn({ username, password })); setNotice('Senha alterada com sucesso.'); }
    catch { setNotice('Senha alterada com sucesso. Entre novamente com sua nova senha.'); }
  }
  if (session && !firstAccess && !needsContext) return <Dashboard session={session} context={context} connection={connection} theme={theme} toggleTheme={toggleTheme} onLogout={() => { void logout(); }} onRefresh={() => setConnectionRevision(value => value + 1)} loggingOut={loggingOut} notice={notice} />;
  return (
    <div className="page-background">
      <div className="application-window">
        <header className="application-header">
          <div className="header-brand"><Icon name="shield" /><span>COMERIUM ACESSO</span><span className="header-description">Controle de acesso</span></div>
          <button className="theme-button" onClick={toggleTheme} type="button" aria-label={`Ativar tema ${theme === 'dark' ? 'claro' : 'escuro'}`}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /><span>Tema {theme === 'dark' ? 'claro' : 'escuro'}</span></button>
        </header>
        <main className="login-layout">
          <InstitutionalPanel />
          <section className="authentication-panel" aria-labelledby="login-title">
            <div className="authentication-content">
              <div className="login-heading"><span className="eyebrow">{firstAccess ? 'PRIMEIRO ACESSO' : needsContext ? 'SEU AMBIENTE' : 'BEM-VINDO'}</span><h2 id="login-title">{firstAccess ? 'Defina uma nova senha' : needsContext ? 'Selecione seu contexto' : 'Acessar o sistema'}</h2><p>{firstAccess ? 'Substitua sua senha temporária para continuar.' : needsContext ? 'Escolha a empresa e a unidade em que deseja entrar.' : 'Informe seu nome de usuário e senha para continuar.'}</p></div>
              {notice && <p className="form-message login-notice" role="status">{notice}</p>}
              {firstAccess && session ? <><div className="availability-notice"><Icon name="lock" /><p><strong>Troca de senha obrigatória</strong><span>Olá, {session.user.full_name}. Defina sua senha pessoal antes de acessar o sistema.</span></p></div><ChangePasswordForm session={session} onChanged={passwordChanged} onSessionLost={sessionLost} /></> : needsContext && session ? <ContextPicker token={session.token} onSelected={setContext} onSessionLost={sessionLost} /> : <LoginForm onAuthenticated={authenticated} />}
              {session && <button className="text-button" type="button" disabled={loggingOut} onClick={() => { void logout(); }}>Sair da conta</button>}
            </div>
            <ConnectivityStatus connection={connection} />
          </section>
        </main>
        <footer className="application-footer"><span>COMERIUM ACESSO</span><span>Desenvolvido por <strong>Alex T.I.</strong></span></footer>
      </div>
      <p className="page-caption">Tecnologia para conectar. Segurança para evoluir.</p>
    </div>
  );
}
