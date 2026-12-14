import React, { useState } from 'react';
import ModalDialog from './ModalDialog.jsx';

// PATCH /api/postagens/{id}: o backend só permite alterar título e descrição.
export default function EditMaterialModal({ client, material, onClose, onSaved, onSignedOut }) {
  const [title, setTitle] = useState(material.title);
  const [description, setDescription] = useState(material.description);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!title.trim()) { setError('Informe o título do material.'); return; }
    if (title.trim().length > 255) { setError('O título deve ter até 255 caracteres.'); return; }
    setBusy(true);
    setError('');
    try {
      onSaved(await client.updatePost(material.id, { titulo: title, descricao: description }));
    } catch (failure) {
      if (failure.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
      else { setError(failure.message); setBusy(false); }
    }
  }

  return <ModalDialog id="edit" eyebrow="MEUS MATERIAIS" title="Editar material" busy={busy} onClose={onClose}
    description="Disciplina, conteúdo, tags e arquivos não podem ser alterados depois da publicação.">
    <form onSubmit={submit} className="upload-form" aria-busy={busy} noValidate>
      <fieldset disabled={busy}>
        <label className="upload-field">Título do material<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={255} /></label>
        <label className="upload-field">Descrição<textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={1500} rows={4} /></label>
      </fieldset>
      <p role="alert" className="upload-error">{error}</p>
      <div className="upload-dialog-actions">
        <button type="button" className="card-action bg-surface-container-highest" disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="submit" disabled={busy} className="card-action bg-primary-container text-on-primary-container">{busy ? 'Salvando…' : 'Salvar alterações'}</button>
      </div>
    </form>
  </ModalDialog>;
}
