import React, { useState } from 'react';
import Icon from './Icon.jsx';
import { materialDateLabel, ratingLabel } from '../data/catalog.js';

const statuses = { RASCUNHO: 'Rascunho', PUBLICADA: 'Publicada', ARQUIVADA: 'Arquivada', SUSPENSA: 'Suspensa' };
const roles = { professor: 'Professor', student: 'Aluno', admin: 'Administrador', unknown: 'Autor' };

export default function MaterialCard({ material, user, onEdit, onDelete, onArchive, onOpen, onModerate }) {
  // confirming: null | 'delete' | 'archive' | 'republish'
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Mesma regra do backend: autor ou administrador.
  const isAuthor = Boolean(user) && user.id === material.authorId;
  const canManage = isAuthor || user?.perfil === 'ADMIN';
  // O aviso de denúncia muda conforme quem lê: o autor aguarda a análise; o admin é quem analisa.
  const moderator = !isAuthor && user?.perfil === 'ADMIN';
  const suspended = material.status === 'SUSPENSA';
  const archived = material.status === 'ARQUIVADA';
  // D7: com denúncia não se exclui (só arquiva); com denúncia pendente ou suspenso não se edita.
  const canEdit = canManage && !archived && !suspended && !material.pendingReport;
  const canDelete = canManage && !material.hasReport;
  const canArchive = canManage && !archived && (material.hasReport || suspended);

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); setConfirming(null); }
    catch (failure) { setError(failure.message); setConfirming(null); }
    finally { setBusy(false); }
  }

  const author = material.author || 'Autor não informado';
  const initials = author.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  const dateLabel = materialDateLabel(material.uploadedAt);
  const attachments = material.attachments || [];
  const prompts = {
    delete: ['Excluir este material e seus arquivos?', 'Confirmar exclusão', 'Excluindo…', () => onDelete(material)],
    archive: ['Arquivar este material? Ele sai do acervo, mas continua em "Meus materiais".', 'Confirmar arquivamento', 'Arquivando…', () => onArchive(material, false)],
    republish: ['Arquivar este material e abrir o envio de uma nova versão?', 'Arquivar e continuar', 'Arquivando…', () => onArchive(material, true)],
  };

  return <article className="material-card group relative rounded-2xl bg-surface-container-low hover:bg-surface-container p-space-lg flex flex-col justify-between transition-all duration-200 shadow-lg" aria-labelledby={`title-${material.id}`}>
    <div className="flex flex-col gap-space-md">
      <div className="flex flex-wrap items-center justify-between gap-space-sm">
        <span className="rounded bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm px-space-sm py-1">{attachments.length ? `${attachments.length} ${attachments.length === 1 ? 'arquivo' : 'arquivos'}` : 'Sem anexo'}</span>
        <span className={`rounded-full px-space-sm py-1 text-label-sm ${suspended ? 'text-error bg-error-container/40' : 'text-primary bg-primary/10'}`}>{statuses[material.status] || material.status}</span>
      </div>
      <div>
        <p className="text-outline font-label-sm text-label-sm uppercase tracking-wider">{material.discipline || 'Disciplina não informada'}</p>
        <h3 id={`title-${material.id}`} className="font-headline-sm text-headline-sm text-on-surface mt-space-xs">{material.title}</h3>
        <p className="font-body-sm text-body-sm text-on-surface-variant mt-space-sm">{material.description}</p>
      </div>
      <div className="flex items-center gap-space-sm">
        <span className="author-avatar" aria-hidden="true">{initials}</span>
        <div className="min-w-0"><p className="font-label-md text-label-md author-name">{author}</p><p className="text-body-sm text-outline">{roles[material.authorRole]}</p></div>
      </div>
      <div className="material-stats">
        <span title="Média ponderada das notas"><Icon name="star" className="text-tertiary" />{ratingLabel(material)}</span>
        <span><Icon name="chat" />{material.commentCount} {material.commentCount === 1 ? 'comentário' : 'comentários'}</span>
      </div>
      {material.verified && <span className="text-body-sm text-primary">Material verificado</span>}
      {dateLabel && <div className="upload-date"><Icon name="calendar_today" className="text-base" /><span>Enviado em <time dateTime={material.uploadedAt}>{dateLabel}</time></span></div>}
      {isAuthor && suspended && <p className="material-warning">Suspenso porque mais de 70% de quem viu denunciou. Arquive-o para voltar a publicar.</p>}
      {isAuthor && !suspended && !archived && material.hasReport && <p className="material-warning">Este material recebeu denúncia: não pode ser excluído{material.pendingReport ? ' nem editado enquanto ela estiver em análise' : ''}, mas pode ser arquivado.</p>}
      {moderator && !archived && (suspended || material.pendingReport) && <div className="material-warning">
        <p>{suspended ? 'Suspenso automaticamente: mais de 70% de quem viu denunciou. ' : ''}Denúncia pendente: cabe a você analisá-la em Moderação.</p>
        {onModerate && <button type="button" onClick={onModerate} aria-label={`Analisar denúncia de ${material.title}`} className="card-action bg-surface-container-highest mt-space-xs"><Icon name="shield" className="text-base" />Analisar denúncia</button>}
      </div>}
      {moderator && !suspended && !archived && material.hasReport && !material.pendingReport && <p className="material-warning">Já recebeu denúncia: fica no histórico de moderação, então pode ser arquivado, mas não excluído.</p>}
    </div>
    <div className="attachment-list">
      {attachments.map(file => <div key={file.id}>
        <p className="attachment-name">{file.filename} • {file.format}{Number.isFinite(file.bytes) && ` • ${(file.bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`}</p>
        {file.url ? <a href={file.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${file.filename} (nova aba)`} className="card-action bg-primary-container text-on-primary-container"><Icon name="open_in_new" className="text-base" />Abrir arquivo</a> : <p className="text-body-sm text-outline">Arquivo sem endereço disponível.</p>}
      </div>)}
      {attachments.length === 0 && <p className="text-body-sm text-outline">Esta postagem não possui arquivos anexados.</p>}
      {onOpen && <button type="button" onClick={() => onOpen(material)} aria-label={`Detalhes de ${material.title}`} className="card-action bg-surface-container-highest"><Icon name="chat" className="text-base" />Avaliar e comentar</button>}
    </div>
    {canManage && (canEdit || canDelete || canArchive) && <div className="flex flex-wrap gap-space-xs mt-space-md" aria-busy={busy}>
      {confirming ? <>
        <span className="text-body-sm text-on-surface-variant w-full">{prompts[confirming][0]}</span>
        <button type="button" disabled={busy} onClick={() => setConfirming(null)} className="card-action bg-surface-container-highest">Cancelar</button>
        <button type="button" disabled={busy} onClick={() => run(prompts[confirming][3])} className={`card-action ${confirming === 'delete' ? 'bg-error-container text-on-error-container' : 'bg-primary-container text-on-primary-container'}`}>{busy ? prompts[confirming][2] : prompts[confirming][1]}</button>
      </> : <>
        {canEdit && <button type="button" onClick={() => onEdit(material)} aria-label={`Editar ${material.title}`} className="card-action bg-surface-container-highest"><Icon name="edit" className="text-base" />Editar</button>}
        {canDelete && <button type="button" onClick={() => { setError(''); setConfirming('delete'); }} aria-label={`Excluir ${material.title}`} className="card-action bg-surface-container-highest"><Icon name="delete" className="text-base" />Excluir</button>}
        {canArchive && <button type="button" onClick={() => { setError(''); setConfirming('archive'); }} aria-label={`Arquivar ${material.title}`} className="card-action bg-surface-container-highest"><Icon name="archive" className="text-base" />Arquivar</button>}
        {canArchive && isAuthor && <button type="button" onClick={() => { setError(''); setConfirming('republish'); }} aria-label={`Arquivar e publicar nova versão de ${material.title}`} className="card-action bg-primary-container text-on-primary-container"><Icon name="upload_file" className="text-base" />Arquivar e publicar nova versão</button>}
      </>}
      {error && <p role="alert" className="upload-error w-full">{error}</p>}
    </div>}
  </article>;
}
