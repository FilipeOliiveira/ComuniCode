import React, { useCallback, useEffect, useState } from 'react';
import ModalDialog from './ModalDialog.jsx';
import { reasons } from './MaterialDetailModal.jsx';
import { materialDateLabel } from '../data/catalog.js';

const itemStatuses = { PUBLICADA: 'Publicado', SUSPENSA: 'Suspenso', ARQUIVADA: 'Arquivado', RASCUNHO: 'Rascunho',
  ATIVO: 'Ativo', OCULTO: 'Oculto', SUSPENSO: 'Suspenso', ARQUIVADO: 'Arquivado', DELETADO: 'Excluído' };
const reportStatuses = { PENDENTE: 'Pendente', ANALISADA: 'Aceita', REJEITADA: 'Rejeitada' };
const reasonLabel = id => reasons.find(item => item.id === id)?.label || id;

/** Fila de moderação (só ADMIN): aceitar, aceitar e arquivar, ou rejeitar denúncias. */
export default function ModerationModal({ client, onClose, onChanged, onSignedOut }) {
  const [filter, setFilter] = useState('PENDENTE');
  const [reports, setReports] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async signal => {
    try {
      const list = await client.reports(filter === 'TODAS' ? undefined : filter, { signal });
      if (!signal?.aborted) setReports(list);
    } catch (failure) {
      if (signal?.aborted || failure.name === 'AbortError') return;
      if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
      else setError(failure.message);
    }
  }, [client, filter, onSignedOut]);

  useEffect(() => {
    const controller = new AbortController();
    setReports(null);
    setError('');
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function resolve(report, status, arquivarItem = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await client.resolveReport(report.id, { status, arquivarItem });
      setNotice(status === 'REJEITADA' ? 'Denúncia rejeitada.' : arquivarItem ? 'Denúncia aceita e item arquivado.' : 'Denúncia aceita.');
      await load();
      onChanged?.();
    } catch (failure) {
      if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
      else setError(failure.message);
    } finally { setBusy(false); }
  }

  return <ModalDialog id="moderation" eyebrow="ADMINISTRAÇÃO" title="Moderação" busy={busy} onClose={onClose}
    description="Denúncias de materiais e comentários. Um item é suspenso automaticamente quando mais de 70% de quem o viu denunciou (com pelo menos 10 visualizações); rejeitar denúncias pode reativá-lo.">
    <div className="flex flex-wrap gap-space-xs mt-space-md" role="group" aria-label="Filtrar denúncias">
      {[['PENDENTE', 'Pendentes'], ['TODAS', 'Todas']].map(([id, label]) => <button key={id} type="button" disabled={busy} aria-pressed={filter === id}
        onClick={() => setFilter(id)} className={`card-action ${filter === id ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-highest'}`}>{label}</button>)}
    </div>
    {notice && <p role="status" className="upload-notice mt-space-md">{notice}</p>}
    {error && <p role="alert" className="upload-error">{error}</p>}
    {reports === null ? !error && <p className="text-body-sm text-outline mt-space-md">Carregando denúncias…</p>
      : reports.length === 0 ? <p className="text-body-sm text-outline mt-space-md">{filter === 'PENDENTE' ? 'Nenhuma denúncia pendente.' : 'Nenhuma denúncia registrada.'}</p>
      : <ul className="comment-list mt-space-md" aria-label="Denúncias">
        {reports.map(report => <li key={report.id} className="comment-item">
          <p className="text-label-md font-label-md">{report.alvo === 'COMENTARIO' ? 'Comentário' : 'Material'} • {reasonLabel(report.motivo)}
            <span className="text-outline font-normal"> • {reportStatuses[report.status]} • {materialDateLabel(report.dataCriacao)}</span></p>
          <p className="text-body-sm">{report.alvo === 'COMENTARIO' ? <>“{report.comentarioTexto}” <span className="text-outline">em “{report.postagemTitulo}”</span></> : <>“{report.postagemTitulo}”</>}</p>
          <p className="text-body-sm text-outline">Autor: {report.autorItemNome} • Situação do item: {itemStatuses[report.itemStatus] || report.itemStatus} • Denunciado por {report.denuncianteNome}</p>
          {report.descricao && <p className="text-body-sm">Detalhes: {report.descricao}</p>}
          <p className="text-body-sm text-outline">{report.denunciantes} de {report.visualizadores} {report.visualizadores === 1 ? 'pessoa que viu denunciou' : 'pessoas que viram denunciaram'} ({Math.round(report.percentual * 100)}%)</p>
          {report.status === 'PENDENTE' && <div className="flex flex-wrap gap-space-xs mt-space-xs">
            <button type="button" disabled={busy} onClick={() => resolve(report, 'REJEITADA')} className="comment-action">Rejeitar</button>
            <button type="button" disabled={busy} onClick={() => resolve(report, 'ANALISADA')} className="comment-action text-primary">Aceitar</button>
            {!['ARQUIVADA', 'ARQUIVADO', 'DELETADO'].includes(report.itemStatus) && <button type="button" disabled={busy} onClick={() => resolve(report, 'ANALISADA', true)} className="comment-action text-error">Aceitar e arquivar item</button>}
          </div>}
        </li>)}
      </ul>}
  </ModalDialog>;
}
