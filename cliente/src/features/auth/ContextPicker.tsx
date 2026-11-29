import { useEffect, useState } from 'react';
import { authMessage, contexts, selectContext, type ContextPage, type OrganizationContext } from './auth.service';
import { HttpError } from '../../services/http';

export function ContextPicker({ token, onSelected, onSessionLost }: { token: string; onSelected: (context: OrganizationContext) => void; onSessionLost: () => void }) {
  const [company, setCompany] = useState('');
  const [unit, setUnit] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ContextPage>();
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    void contexts(token, page, company || undefined, abort.signal).then(setItems).catch((error: unknown) => {
      if (abort.signal.aborted) return;
      if (error instanceof HttpError && error.status === 401) onSessionLost();
      else setMessage(authMessage(error));
    });
    return () => abort.abort();
  }, [token, page, company, reload, onSessionLost]);
  function reset() { setCompany(''); setUnit(''); setItems(undefined); setPage(1); setMessage(''); }
  async function confirm() {
    setPending(true); setMessage('');
    try { onSelected(await selectContext(token, company, unit)); }
    catch (error) { if (error instanceof HttpError && error.status === 401) onSessionLost(); else setMessage(authMessage(error)); }
    finally { setPending(false); }
  }
  return <div className="context-picker"><div className="form-field"><label htmlFor="context-choice">{company ? 'Unidade' : 'Empresa'}</label><select id="context-choice" value={company ? unit : ''} disabled={pending || !items} onChange={e => { if (company) setUnit(e.target.value); else { setCompany(e.target.value); setPage(1); setItems(undefined); } }}><option value="">Selecione {company ? 'a unidade' : 'a empresa'}</option>{items?.data.map(item => <option key={item.id} value={item.id}>{item.display_name ?? item.name}</option>)}</select></div>
    {!items && !message && <p role="status">Carregando contextos…</p>}
    {items?.data.length === 0 && <p>Nenhum contexto disponível. Consulte o administrador.</p>}
    <div className="context-pagination"><button type="button" disabled={page === 1 || pending} onClick={() => { setPage(p => p - 1); setItems(undefined); setUnit(''); }}>Anterior</button><span>Página {page}</span><button type="button" disabled={!items?.hasMore || pending} onClick={() => { setPage(p => p + 1); setItems(undefined); setUnit(''); }}>Próxima</button></div>
    {company && <button className="text-button" type="button" onClick={reset}>Escolher outra empresa</button>}
    <button className="primary-button" disabled={!company || !unit || pending} onClick={() => { void confirm(); }}>{pending ? 'Validando…' : 'Continuar'}</button>
    {message && <><p className="form-message" role="alert">{message}</p><button className="text-button" type="button" onClick={() => { setMessage(''); setReload(n => n + 1); }}>Tentar novamente</button></>}
  </div>;
}
