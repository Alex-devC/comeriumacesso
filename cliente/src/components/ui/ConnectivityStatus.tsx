import type { Connectivity, HealthReason, ServiceHealth } from '../../types/connectivity';
import { Icon } from './Icon';

const details: Record<HealthReason, string> = {
  checking: 'Consultando os serviços…',
  ok: 'Resposta confirmada pelo serviço.',
  timeout: 'Tempo limite da consulta excedido.',
  network: 'Falha de comunicação com o serviço.',
  http: 'O serviço retornou uma resposta HTTP inesperada.',
  'invalid-response': 'A resposta recebida não corresponde ao estado esperado.',
  'database-unavailable': 'A aplicação informou que o banco está indisponível.',
  'not-ready': 'A aplicação ainda não está pronta; o banco não pôde ser confirmado.',
};
function StatusItem({ kind, health }: { kind: 'api' | 'database'; health: ServiceHealth }) {
  const label = kind === 'api'
    ? { checking: 'Verificando API', available: 'API conectada', unavailable: 'API indisponível', unknown: 'API não verificada' }[health.state]
    : { checking: 'Verificando banco', available: 'Banco disponível', unavailable: 'Banco indisponível', unknown: 'Banco não verificado' }[health.state];
  return <div className={`service-status state-${health.state}`}>
    <Icon name={kind === 'api' ? 'server' : 'database'} />
    <div><span className="service-label"><span className="status-dot" />{label}</span><p>{details[health.reason]}</p></div>
  </div>;
}
export function ConnectivityStatus({ connection }: { connection: Connectivity }) {
  return (
    <section className="connectivity-section" aria-label="Conectividade dos serviços">
      <div className="connectivity-heading"><span>STATUS DOS SERVIÇOS</span><span className="automatic-label">Verificação automática</span></div>
      <div role="status" aria-live="polite" aria-atomic="true" className="service-grid">
        <StatusItem kind="api" health={connection.api} />
        <StatusItem kind="database" health={connection.database} />
      </div>
      <p className="last-check">{connection.checkedAt ? `Última consulta às ${connection.checkedAt.toLocaleTimeString('pt-BR')}` : 'Aguardando a primeira consulta aos serviços.'}</p>
    </section>
  );
}
