import React, { useEffect, useRef } from 'react';

// Mesmo comportamento do PublishMaterialModal: <dialog> modal, Esc e clique fora fecham (se não estiver ocupado).
export default function ModalDialog({ id, eyebrow, title, description, busy, onClose, children }) {
  const dialog = useRef(null);
  const close = () => { if (!busy) onClose(); };

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    dialog.current.showModal();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  return (
    <dialog ref={dialog} className="upload-dialog" aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-scope` : undefined}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const bounds = dialog.current.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
      }}>
      <div className="upload-dialog-header">
        <div><p className="text-primary text-label-md font-label-md">{eyebrow}</p><h2 id={`${id}-title`} className="font-headline-lg text-headline-lg mt-1">{title}</h2></div>
        <button type="button" className="modal-close" aria-label={`Fechar ${title.toLowerCase()}`} disabled={busy} onClick={close}>×</button>
      </div>
      {description && <p id={`${id}-scope`} className="text-body-sm text-on-surface-variant">{description}</p>}
      {children}
    </dialog>
  );
}
