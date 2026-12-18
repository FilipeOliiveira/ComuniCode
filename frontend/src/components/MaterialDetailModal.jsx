import React, { useCallback, useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import ModalDialog from './ModalDialog.jsx';
import { materialDateLabel, materialFromApi } from '../data/catalog.js';

export const reasons = [
  { id: 'SPAM', label: 'Spam ou propaganda' },
  { id: 'OFENSIVO', label: 'Conteúdo ofensivo' },
  { id: 'PLAGIO', label: 'Plágio' },
  { id: 'OUTRO', label: 'Outro motivo' },
];
const roles = { ALUNO: 'Aluno', PROFESSOR: 'Professor', ADMIN: 'Administrador' };
const commentStatuses = { OCULTO: 'Oculto pela moderação', SUSPENSO: 'Suspenso por denúncias', ARQUIVADO: 'Arquivado' };
const MAX_COMMENT = 2000;

// Formulário de denúncia reutilizado para o material e para cada comentário.
function ReportForm({ label, busy, onSubmit, onCancel }) {
  const [motivo, setMotivo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [error, setError] = useState('');
  function submit(event) {
    event.preventDefault();
    if (!motivo) { setError('Escolha o motivo da denúncia.'); return; }
    if (motivo === 'OUTRO' && !descricao.trim()) { setError('Descreva o problema quando o motivo for "Outro".'); return; }
    setError('');
    onSubmit({ motivo, descricao });
  }
  return <form onSubmit={submit} className="report-form" aria-label={label} noValidate>
    <fieldset disabled={busy}>
      <label className="upload-field">Motivo<select value={motivo} onChange={event => setMotivo(event.target.value)}>
        <option value="">Selecione o motivo</option>
        {reasons.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <label className="upload-field">Detalhes (opcional, obrigatório em "Outro")<textarea value={descricao} onChange={event => setDescricao(event.target.value)} rows={2} maxLength={1000} /></label>
    </fieldset>
    {error && <p className="upload-error">{error}</p>}
    <div className="flex flex-wrap gap-space-xs mt-space-sm">
      <button type="button" disabled={busy} onClick={onCancel} className="card-action bg-surface-container-highest">Cancelar</button>
      <button type="submit" disabled={busy} className="card-action bg-error-container text-on-error-container">Enviar denúncia</button>
    </div>
  </form>;
}

/**
 * Detalhe do material: abrir conta como visualização (GET /api/postagens/{id}).
 * onUpdate(id, campos) mantém o card do acervo em dia (média, votos, comentários, status).
 */
export default function MaterialDetailModal({ client, material: initial, user, onClose, onUpdate, onSignedOut }) {
  const [material, setMaterial] = useState(initial);
  const [rating, setRating] = useState(null);
  const [comments, setComments] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(null); // { id, texto }
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [reporting, setReporting] = useState(null); // 'post' | id do comentário

  const isAuthor = user.id === material.authorId;
  const isAdmin = user.perfil === 'ADMIN';
  const canVerify = isAdmin || user.perfil === 'PROFESSOR';
  const published = material.status === 'PUBLICADA';

  const fail = useCallback(failure => {
    if (failure.name === 'AbortError') return;
    if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
    else setError(failure.message);
  }, [onSignedOut]);

  const syncComments = useCallback(list => {
    setComments(list);
    onUpdate?.(initial.id, { commentCount: list.filter(item => item.status === 'ATIVO').length });
  }, [initial.id, onUpdate]);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([client.post(initial.id, options), client.rating(initial.id, options), client.comments(initial.id, options)])
      .then(([post, summary, list]) => {
        if (controller.signal.aborted) return;
        const fresh = materialFromApi(post);
        setMaterial(fresh);
        setRating(summary);
        syncComments(list);
        onUpdate?.(initial.id, fresh);
      })
      .catch(failure => {
        if (controller.signal.aborted) return;
        if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
        else setLoadError(failure.message);
      });
    return () => controller.abort();
  }, [client, initial.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(action, success) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      if (success) setNotice(success);
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }

  const reloadComments = async () => syncComments(await client.comments(material.id));
  const applyRating = summary => {
    setRating(summary);
    onUpdate?.(material.id, { rating: Number(summary.media) || 0, ratingCount: summary.totalAvaliacoes, score: Number(summary.scoreRelevancia) || 0, verified: summary.verificada });
    setMaterial(current => ({ ...current, verified: summary.verificada }));
  };

  const rate = nota => act(async () => applyRating(await client.rate(material.id, nota)), `Sua nota ${nota} foi registrada.`);
  const unrate = () => act(async () => { await client.removeRating(material.id); applyRating(await client.rating(material.id)); }, 'Sua avaliação foi removida.');
  const verify = value => act(async () => applyRating(await client.setVerified(material.id, value)),
    value ? 'Material marcado como verificado.' : 'Selo de verificado removido.');

  function submitComment(event) {
    event.preventDefault();
    if (!draft.trim()) { setError('Escreva o comentário.'); return; }
    if (draft.trim().length > MAX_COMMENT) { setError(`O comentário deve ter até ${MAX_COMMENT} caracteres.`); return; }
    act(async () => { await client.createComment(material.id, draft); setDraft(''); await reloadComments(); }, 'Comentário publicado.');
  }

  const saveEdit = () => act(async () => { await client.updateComment(editing.id, editing.texto); setEditing(null); await reloadComments(); }, 'Comentário atualizado.');
  const removeComment = id => act(async () => { await client.deleteComment(id); setConfirmDelete(null); await reloadComments(); }, 'Comentário excluído.');
  const archiveComment = (comment, rewrite) => act(async () => {
    await client.archiveComment(comment.id);
    if (rewrite) setDraft(comment.texto);
    await reloadComments();
  }, rewrite ? 'Comentário arquivado. O texto antigo está no campo abaixo para você corrigir.' : 'Comentário arquivado.');
  const moderate = (id, status) => act(async () => { await client.setCommentStatus(id, status); await reloadComments(); },
    status === 'OCULTO' ? 'Comentário ocultado.' : 'Comentário reexibido.');
  const report = data => act(async () => {
    if (reporting === 'post') await client.reportPost(material.id, data);
    else await client.reportComment(reporting, data);
    setReporting(null);
  }, 'Denúncia enviada. A moderação vai analisar.');

  const dateLabel = materialDateLabel(material.uploadedAt);
  const myRating = rating?.minhaNota ?? 0;

  return <ModalDialog id="detail" eyebrow={(material.discipline || 'MATERIAL').toUpperCase()} title={material.title} busy={false} onClose={onClose}
    description={[material.author && `Por ${material.author}`, material.content, dateLabel && `enviado em ${dateLabel}`].filter(Boolean).join(' • ')}>
    {material.description && <p className="text-body-sm mt-space-md">{material.description}</p>}
    {material.tags?.length > 0 && <p className="text-body-sm text-outline mt-space-sm">Tags: {material.tags.join(', ')}</p>}
    {loadError && <p role="alert" className="upload-error">{loadError}</p>}
    {notice && <p role="status" className="upload-notice mt-space-md">{notice}</p>}
    {error && <p role="alert" className="upload-error">{error}</p>}

    {!loadError && <>
      <section className="detail-block" aria-labelledby="detail-rating">
        <h3 id="detail-rating" className="detail-title"><Icon name="star" className="text-tertiary" />Avaliação</h3>
        {rating === null ? <p className="text-body-sm text-outline">Carregando…</p> : <>
          <p className="text-body-sm">{rating.totalAvaliacoes
            ? `Média ${Number(rating.media).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} de 5 em ${rating.totalAvaliacoes} ${rating.totalAvaliacoes === 1 ? 'avaliação' : 'avaliações'} (voto de professor vale 3, de administrador vale 5).`
            : 'Ainda sem avaliações.'}{rating.verificada && ' • Material verificado'}</p>
          {isAuthor ? <p className="text-body-sm text-outline">Você não pode avaliar o próprio material.</p>
            : !published ? <p className="text-body-sm text-outline">Só materiais publicados recebem avaliações.</p>
            : <div className="flex flex-wrap items-center gap-space-xs mt-space-sm" role="group" aria-label="Sua nota">
              {[1, 2, 3, 4, 5].map(nota => <button key={nota} type="button" disabled={busy} onClick={() => rate(nota)}
                aria-label={`Dar nota ${nota}`} aria-pressed={myRating === nota} className={`star-button ${nota <= myRating ? 'is-on' : ''}`}><Icon name="star" /></button>)}
              {myRating > 0 && <button type="button" disabled={busy} onClick={unrate} className="text-body-sm text-primary ml-space-sm">Remover minha nota</button>}
            </div>}
          {canVerify && <button type="button" disabled={busy} onClick={() => verify(!rating.verificada)} className="card-action bg-surface-container-highest mt-space-sm">
            <Icon name="shield" className="text-base" />{rating.verificada ? 'Remover selo de verificado' : 'Marcar como verificado'}</button>}
        </>}
      </section>

      {!isAuthor && published && <section className="detail-block">
        {reporting === 'post'
          ? <ReportForm label="Denunciar material" busy={busy} onSubmit={report} onCancel={() => setReporting(null)} />
          : <button type="button" onClick={() => { setNotice(''); setReporting('post'); }} className="text-body-sm text-error inline-flex items-center gap-1"><Icon name="flag" />Denunciar material</button>}
      </section>}

      <section className="detail-block" aria-labelledby="detail-comments">
        <h3 id="detail-comments" className="detail-title"><Icon name="chat" />Comentários{comments && ` (${comments.filter(item => item.status === 'ATIVO').length})`}</h3>
        {comments === null ? <p className="text-body-sm text-outline">Carregando comentários…</p>
          : comments.length === 0 ? <p className="text-body-sm text-outline">Nenhum comentário ainda.</p>
          : <ul className="comment-list" aria-label="Comentários">
            {comments.map(comment => {
              const mine = comment.autorId === user.id;
              return <li key={comment.id} className={`comment-item ${comment.status !== 'ATIVO' ? 'is-muted' : ''}`}>
                <p className="text-label-md font-label-md">{comment.autorNome} <span className="text-outline font-normal">• {roles[comment.autorPerfil] || comment.autorPerfil} • {materialDateLabel(comment.dataCriacao)}{comment.editado ? ' • editado' : ''}</span></p>
                {commentStatuses[comment.status] && <p className="text-label-sm text-error">{commentStatuses[comment.status]}</p>}
                {editing?.id === comment.id
                  ? <label className="upload-field">Editar comentário<textarea value={editing.texto} rows={3} maxLength={MAX_COMMENT} onChange={event => setEditing({ ...editing, texto: event.target.value })} /></label>
                  : <p className="text-body-sm whitespace-pre-wrap">{comment.texto}</p>}
                {mine && comment.possuiDenuncia && comment.status === 'ATIVO' && <p className="text-label-sm text-outline">Este comentário recebeu denúncia: não pode ser excluído, mas pode ser arquivado.</p>}
                <div className="flex flex-wrap gap-space-xs mt-space-xs">
                  {editing?.id === comment.id ? <>
                    <button type="button" disabled={busy} onClick={() => setEditing(null)} className="comment-action">Cancelar</button>
                    <button type="button" disabled={busy} onClick={saveEdit} className="comment-action text-primary">Salvar</button>
                  </> : confirmDelete === comment.id ? <>
                    <span className="text-body-sm">Excluir este comentário?</span>
                    <button type="button" disabled={busy} onClick={() => setConfirmDelete(null)} className="comment-action">Não</button>
                    <button type="button" disabled={busy} onClick={() => removeComment(comment.id)} className="comment-action text-error">Sim, excluir</button>
                  </> : <>
                    {comment.podeEditar && <button type="button" disabled={busy} onClick={() => setEditing({ id: comment.id, texto: comment.texto })} className="comment-action">Editar</button>}
                    {comment.podeExcluir && <button type="button" disabled={busy} onClick={() => setConfirmDelete(comment.id)} className="comment-action">Excluir comentário</button>}
                    {comment.podeArquivar && (comment.possuiDenuncia || comment.status === 'SUSPENSO') && (mine
                      ? <button type="button" disabled={busy} onClick={() => archiveComment(comment, true)} className="comment-action text-primary">Arquivar e escrever outro</button>
                      : <button type="button" disabled={busy} onClick={() => archiveComment(comment, false)} className="comment-action">Arquivar comentário</button>)}
                    {isAdmin && comment.status === 'ATIVO' && <button type="button" disabled={busy} onClick={() => moderate(comment.id, 'OCULTO')} className="comment-action">Ocultar</button>}
                    {isAdmin && comment.status === 'OCULTO' && <button type="button" disabled={busy} onClick={() => moderate(comment.id, 'ATIVO')} className="comment-action">Reexibir</button>}
                    {!mine && comment.status === 'ATIVO' && reporting !== comment.id && <button type="button" disabled={busy} onClick={() => { setNotice(''); setReporting(comment.id); }} className="comment-action text-error">Denunciar comentário</button>}
                  </>}
                </div>
                {reporting === comment.id && <ReportForm label="Denunciar comentário" busy={busy} onSubmit={report} onCancel={() => setReporting(null)} />}
              </li>;
            })}
          </ul>}
        {published ? <form onSubmit={submitComment} className="mt-space-md" noValidate>
          <label className="upload-field">Escreva um comentário<textarea value={draft} onChange={event => setDraft(event.target.value)} rows={3} maxLength={MAX_COMMENT} placeholder="Dúvidas, elogios ou complementos sobre o material." /></label>
          <div className="upload-dialog-actions">
            <button type="button" className="card-action bg-surface-container-highest" onClick={onClose}>Fechar</button>
            <button type="submit" disabled={busy} className="card-action bg-primary-container text-on-primary-container">{busy ? 'Enviando…' : 'Publicar comentário'}</button>
          </div>
        </form> : <p className="text-body-sm text-outline mt-space-md">Só materiais publicados recebem comentários.</p>}
      </section>
    </>}
  </ModalDialog>;
}
