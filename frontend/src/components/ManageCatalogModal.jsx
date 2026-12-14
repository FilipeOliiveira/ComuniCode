import React, { useState } from 'react';
import ModalDialog from './ModalDialog.jsx';

const byName = (a, b) => a.label.localeCompare(b.label, 'pt-BR');

// Cadastros que o backend restringe por perfil (SecurityConfig):
// tag e conteúdo -> PROFESSOR ou ADMIN; disciplina e professor -> só ADMIN.
const forms = [
  { id: 'tag', label: 'Tag', roles: ['PROFESSOR', 'ADMIN'] },
  { id: 'content', label: 'Conteúdo', roles: ['PROFESSOR', 'ADMIN'] },
  { id: 'discipline', label: 'Disciplina', roles: ['ADMIN'] },
  { id: 'professor', label: 'Professor', roles: ['ADMIN'] },
];

export const canManageCatalog = user => forms.some(form => form.roles.includes(user?.perfil));

export default function ManageCatalogModal({ client, user, disciplines, onClose, onChanged, onSignedOut }) {
  const available = forms.filter(form => form.roles.includes(user.perfil));
  const [kind, setKind] = useState(available[0].id);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  const actions = {
    tag: async values => `Tag “${(await client.createTag(values.nome)).nome}” cadastrada.`,
    content: async values => `Conteúdo “${(await client.createContent(values)).titulo}” cadastrado.`,
    discipline: async values => `Disciplina “${(await client.createDiscipline(values)).nome}” cadastrada.`,
    professor: async values => `Professor(a) ${(await client.registerProfessor(values)).nome} cadastrado(a). Já pode entrar com o e-mail e a senha informados.`,
  };

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setError('');
    setSuccess('');
    if (kind === 'professor' && values.senha !== values.confirmacao) { setError('As senhas não coincidem.'); return; }
    if (kind === 'professor' && new TextEncoder().encode(values.senha).length > 72) { setError('A senha é muito longa. Tente uma senha menor.'); return; }
    setBusy(true);
    try {
      setSuccess(await actions[kind](values));
      form.reset();
      onChanged(kind);
    } catch (failure) {
      if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
      else setError(failure.message);
    } finally { setBusy(false); }
  }

  const choose = next => { if (!busy) { setKind(next); setError(''); setSuccess(''); } };

  return <ModalDialog id="manage" eyebrow="ORGANIZAÇÃO DO ACERVO" title="Cadastros" busy={busy} onClose={onClose}
    description="Cadastre o que os alunos precisam para publicar: tags, conteúdos das disciplinas e, para administradores, disciplinas e professores.">
    <div className="flex flex-wrap gap-space-xs mt-space-md" role="group" aria-label="O que cadastrar">
      {available.map(item => <button key={item.id} type="button" disabled={busy} onClick={() => choose(item.id)} aria-pressed={kind === item.id}
        className={`card-action ${kind === item.id ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-highest'}`}>{item.label}</button>)}
    </div>
    <form key={kind} onSubmit={submit} className="upload-form" aria-busy={busy}>
      <fieldset disabled={busy}>
        {kind === 'tag' && <label className="upload-field">Nome da tag<input name="nome" required maxLength={255} placeholder="Ex.: Lista de exercícios" /></label>}
        {kind === 'content' && <>
          <label className="upload-field">Disciplina<select name="disciplinaId" required defaultValue="">
            <option value="" disabled>Selecione uma disciplina</option>
            {[...disciplines].sort(byName).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select></label>
          <label className="upload-field">Título do conteúdo<input name="titulo" required maxLength={255} placeholder="Ex.: Árvores AVL" /></label>
          <label className="upload-field">Ordem na disciplina<input name="ordem" type="number" min="0" step="1" placeholder="Opcional" /></label>
          <label className="upload-field">Descrição<textarea name="descricao" rows={3} /></label>
        </>}
        {kind === 'discipline' && <>
          <label className="upload-field">Nome<input name="nome" required maxLength={255} /></label>
          <div className="auth-fields">
            <label className="upload-field">Código<input name="codigo" required maxLength={255} /></label>
            <label className="upload-field">Período<input name="periodo" type="number" required min="1" step="1" /></label>
          </div>
          <label className="upload-field">Carga horária (h)<input name="cargaHoraria" type="number" required min="1" step="1" /></label>
          <label className="upload-field">Descrição<textarea name="descricao" rows={3} /></label>
        </>}
        {kind === 'professor' && <>
          <label className="upload-field">Nome completo<input name="nome" autoComplete="off" required maxLength={255} /></label>
          <label className="upload-field">E-mail<input name="email" type="email" autoComplete="off" required maxLength={255} /></label>
          <div className="auth-fields">
            <label className="upload-field">Registro<input name="registro" required maxLength={255} /></label>
            <label className="upload-field">Titulação<input name="titulacao" maxLength={255} placeholder="Ex.: Doutor" /></label>
          </div>
          <label className="upload-field">Senha inicial<input name="senha" type="password" autoComplete="new-password" required /></label>
          <label className="upload-field">Confirmar senha<input name="confirmacao" type="password" autoComplete="new-password" required /></label>
        </>}
      </fieldset>
      {success && <p role="status" className="upload-notice mt-space-md">{success}</p>}
      <p role="alert" className="upload-error">{error}</p>
      <div className="upload-dialog-actions">
        <button type="button" className="card-action bg-surface-container-highest" disabled={busy} onClick={onClose}>Fechar</button>
        <button type="submit" disabled={busy || (kind === 'content' && disciplines.length === 0)} className="card-action bg-primary-container text-on-primary-container">{busy ? 'Salvando…' : 'Cadastrar'}</button>
      </div>
    </form>
  </ModalDialog>;
}
