import { useEffect, useState } from 'react';
import logo from '../../assets/comerium-acesso.png';
import { Icon } from '../../components/ui/Icon';
import { EmptyState } from '../../components/ui/EmptyState';
import { Panel } from '../../components/ui/Panel';
import { ConnectivityStatus } from '../../components/ui/ConnectivityStatus';
import type { Session, OrganizationContext } from '../auth/auth.service';
import type { Connectivity } from '../../types/connectivity';
import { useShortcuts } from '../../shortcuts/useShortcuts';

const modules = [
  { title: 'Entregas', command: 'Entregas', description: 'Registrar e controlar entregas', icon: 'package', color: 'orange' },
  { title: 'Visitas', command: 'Visitas', description: 'Registrar visitantes e autorizações', icon: 'visitors', color: 'blue' },
  { title: 'Prestadores de Serviço', command: 'Prestadores', description: 'Controlar profissionais e serviços', icon: 'worker', color: 'amber' },
  { title: 'Ocorrências', command: 'Ocorrências', description: 'Registrar, consultar e acompanhar', icon: 'warning', color: 'red' },
  { title: 'Enviar Mensagem', command: 'Mensagem ao Morador', description: 'Comunicar-se com o morador', icon: 'mail', color: 'cyan' },
  { title: 'Localizar Unidade', command: 'Localizar Unidade', description: 'Pesquisar unidade e localização', icon: 'map', color: 'teal' },
] as const;

function CurrentTime() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <time dateTime={now.toISOString()}><Icon name="calendar" />{now.toLocaleDateString('pt-BR')} · {now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>;
}

export function Dashboard({ session, context, connection, theme, toggleTheme, onLogout, onRefresh, loggingOut, notice }: { session: Session; context: OrganizationContext | null; connection: Connectivity; theme: string; toggleTheme: () => void; onLogout: () => void; onRefresh: () => void; loggingOut: boolean; notice: string }) {
  useShortcuts({ F5: { execute: onRefresh, allowed: () => !loggingOut && !session.user.must_change_password } });
  const server = { available: 'conectado', unavailable: 'indisponível', checking: 'verificando', unknown: 'não verificado' }[connection.api.state];
  return <div className="system-shell">
    <a className="skip-link" href="#/inicio" onClick={event => { event.preventDefault(); document.getElementById('dashboard-content')?.focus(); }}>Ir para a área de trabalho</a>
    <header className="system-titlebar">
      <div className="system-brand"><img src={logo} alt="COMERIUM ACESSO" /><strong>COMERIUM ACESSO</strong><span>Controle de Acesso</span></div>
      <div className="system-actions">
        <button type="button" onClick={toggleTheme} aria-label={`Ativar tema ${theme === 'dark' ? 'claro' : 'escuro'}`}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /><span>Tema {theme === 'dark' ? 'claro' : 'escuro'}</span></button>
        <button type="button" onClick={onLogout} disabled={loggingOut} aria-label={loggingOut ? 'Saindo…' : 'Sair'}><Icon name="logout" /><span>{loggingOut ? 'Saindo…' : 'Sair'}</span></button>
      </div>
    </header>
    <nav className="ribbon-tabs" aria-label="Navegação principal">
      <a className="main-menu" href="#/inicio"><Icon name="home" />Menu Principal</a>
      <a className="active-tab" href="#/inicio" aria-current="page">Início</a>
      {['Cadastros', 'Funções', 'Relatórios', 'Configurações'].map(name => <button type="button" disabled title="Em preparação" key={name}>{name}</button>)}
    </nav>
    <div className="ribbon-commands" role="toolbar" aria-label="Comandos do início">
      <div className="command-group" role="group" aria-label="Painel">
        <div className="command-items">
          <a href="#/inicio" className="command selected" aria-current="page"><Icon name="dashboard" solid /><span>Dashboard</span></a>
          <button type="button" className="command tone-blue" disabled title="Em preparação"><Icon name="activity" /><span>Movimentações</span></button>
        </div><span className="group-label">Painel</span>
      </div>
      <div className="command-group" role="group" aria-label="Operações da Portaria">
        <div className="command-items">{modules.slice(0, 4).map(item => <button type="button" key={item.title} className={`command tone-${item.color}`} disabled title="Em preparação"><Icon name={item.icon} solid /><span>{item.command}</span></button>)}</div>
        <span className="group-label">Operações da Portaria</span>
      </div>
      <div className="command-group" role="group" aria-label="Comunicação e Apoio">
        <div className="command-items">{modules.slice(4).map(item => <button type="button" className={`command tone-${item.color}`} key={item.title} disabled title="Em preparação"><Icon name={item.icon} solid /><span>{item.command}</span></button>)}</div>
        <span className="group-label">Comunicação e Apoio</span>
      </div>
      <div className="command-group" role="group" aria-label="Monitoramento">
        <div className="command-items">
          <button type="button" className="command tone-teal" onClick={() => document.getElementById('gate-camera')?.scrollIntoView({ block: 'nearest' })}><Icon name="camera" solid /><span>Câmera da Cancela</span></button>
          <button type="button" className="command tone-green" onClick={onRefresh} disabled={loggingOut} aria-keyshortcuts="F5" title="Consultar novamente a conexão com o servidor (F5)"><Icon name="refresh" /><span>Atualizar</span><kbd aria-hidden="true">F5</kbd></button>
        </div><span className="group-label">Monitoramento</span>
      </div>
      <p className="ribbon-note"><Icon name="info" />Módulos em preparação</p>
    </div>
    <div className="identity-bar" aria-label="Contexto do ambiente">
      <div className="identity-details">
        <span className="identity-company"><Icon name="building" /><strong>{context ? `${context.company.display_name} · ${context.unit.name}` : 'Visão da plataforma'}</strong></span>
        <span><Icon name="user" /><span><strong>Usuário:</strong> {session.user.full_name}</span></span>
        <span><Icon name="shield" /><span><strong>Perfil:</strong> <span>{session.user.is_platform_admin ? 'Administrador da plataforma' : 'Usuário autenticado'}</span></span></span>
        <CurrentTime />
      </div>
      <div className="identity-services" role="status">
        <span className={`connection-badge state-${connection.api.state}`}><span className="status-dot" />Servidor: {server}</span>
        <span className="connection-badge state-unknown" title="Não há integração de status do agente disponível"><span className="status-dot" />Agente: não verificado</span>
      </div>
    </div>
    {notice && <p className="session-notice" role="status">{notice}</p>}
    <main className="workspace" id="dashboard-content" tabIndex={-1}>
      <h1 className="sr-only">Visão geral</h1>
      <Panel title="Movimentações Recentes" className="activity-panel" institutional>
        <div className="activity-feed" tabIndex={0} aria-label="Feed de movimentações">
          <EmptyState icon="activity" title="Nenhuma movimentação para exibir" description="O feed estará disponível quando o módulo de movimentações for integrado." />
        </div>
        <p className="panel-footnote">Movimentações ainda não integradas.</p>
      </Panel>
      <div className="dashboard-main" tabIndex={0} aria-label="Indicadores e operações">
        <section className="metrics" aria-label="Indicadores operacionais">
          {[
            { label: 'Visitantes dentro', icon: 'visitors', color: 'blue' },
            { label: 'Entregas aguardando', icon: 'package', color: 'green' },
            { label: 'Prestadores dentro', icon: 'worker', color: 'orange' },
            { label: 'Ocorrências abertas', icon: 'warning', color: 'red' },
          ].map(item => <article className="metric-card ui-card" key={item.label}>
            <span className={`metric-icon fill-${item.color}`}><Icon name={item.icon as 'visitors'} solid /></span>
            <div><strong aria-label="Sem integração">—</strong><h2>{item.label}</h2><small>Ainda não disponível</small></div>
          </article>)}
        </section>
        <section className="module-grid" aria-label="Operações da portaria">
          {modules.map(item => <article className="module-card ui-card" key={item.title}>
            <Icon name={item.icon} className={`tone-${item.color}`} solid />
            <div><h2>{item.title}</h2><p>{item.description}</p><span className="module-status">Em preparação</span></div>
          </article>)}
        </section>
        <div className="lower-panels">
          <Panel title="Câmera da Cancela" icon="camera" id="gate-camera" className="camera-panel" institutional badge={<span className="panel-availability">Não integrada</span>}>
            <EmptyState icon="camera" title="Câmera ainda não disponível" description="A transmissão e a integração com os equipamentos não estão implementadas." />
          </Panel>
          <section className="shortcut-panel" aria-label="Atalhos personalizados">
            <EmptyState icon="plus" title="Atalhos personalizados" description="A personalização de atalhos estará disponível em uma próxima etapa." />
          </section>
        </div>
      </div>
    </main>
    <footer className="system-footer"><span><strong>COMERIUM ACESSO</strong><span className="footer-credit">Desenvolvido por Alex T.I.</span></span><ConnectivityStatus connection={connection} /></footer>
  </div>;
}
