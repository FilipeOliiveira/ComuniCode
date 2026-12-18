import React, { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { materialDateLabel } from '../data/catalog.js';

const REFRESH_MS = 60000;

/**
 * Sino do cabeçalho. Falhas (exceto 401) são silenciosas: o sino nunca bloqueia o acervo.
 * onOpenPost(postagemId) abre o material relacionado à notificação.
 */
export default function NotificationBell({ client, onOpenPost, onSignedOut, refreshKey }) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const box = useRef(null);

  const handle = useCallback(failure => {
    if (failure?.status === 401) onSignedOut('Sua sessão expirou. Entre novamente.');
  }, [onSignedOut]);

  const refreshCount = useCallback(signal => client.notificationCount({ signal })
    .then(data => { if (!signal?.aborted) setCount(Number(data?.naoLidas) || 0); })
    .catch(failure => { if (!signal?.aborted) handle(failure); }), [client, handle]);

  useEffect(() => {
    const controller = new AbortController();
    refreshCount(controller.signal);
    const onFocus = () => refreshCount(controller.signal);
    const timer = setInterval(onFocus, REFRESH_MS);
    window.addEventListener('focus', onFocus);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [refreshCount, refreshKey]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setItems(null);
    client.notifications({ signal: controller.signal })
      .then(list => { if (!controller.signal.aborted) setItems(list); })
      .catch(failure => { if (!controller.signal.aborted) { setItems([]); handle(failure); } });
    const outside = event => { if (box.current && !box.current.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => { controller.abort(); document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, [open, client, handle]);

  async function choose(item) {
    setOpen(false);
    if (!item.lida) {
      setItems(current => current?.map(entry => entry.id === item.id ? { ...entry, lida: true } : entry));
      setCount(value => Math.max(0, value - 1));
      client.markNotificationRead(item.id).catch(handle);
    }
    if (item.postagemId) onOpenPost(item.postagemId);
  }

  async function readAll() {
    try {
      await client.markAllNotificationsRead();
      setItems(current => current?.map(entry => ({ ...entry, lida: true })));
      setCount(0);
    } catch (failure) { handle(failure); }
  }

  return <div className="relative" ref={box}>
    <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-haspopup="true"
      aria-label={count ? `Notificações (${count} não ${count === 1 ? 'lida' : 'lidas'})` : 'Notificações'} className="card-action bg-surface-container-highest notification-button">
      <Icon name="bell" />{count > 0 && <strong className="notification-badge" aria-hidden="true">{count > 99 ? '99+' : count}</strong>}
    </button>
    {open && <div className="notification-panel" role="region" aria-label="Lista de notificações">
      <div className="flex items-center justify-between gap-space-sm mb-space-sm">
        <p className="font-label-md text-label-md">Notificações</p>
        {items?.some(item => !item.lida) && <button type="button" onClick={readAll} className="text-body-sm text-primary">Marcar todas como lidas</button>}
      </div>
      {items === null ? <p className="text-body-sm text-outline">Carregando…</p>
        : items.length === 0 ? <p className="text-body-sm text-outline">Nenhuma notificação por enquanto.</p>
        : <ul className="flex flex-col gap-1">{items.map(item => <li key={item.id}>
          <button type="button" onClick={() => choose(item)} className={`notification-item ${item.lida ? '' : 'is-unread'}`}>
            <span>{item.mensagem}</span>
            <small>{materialDateLabel(item.dataCriacao)}{item.lida ? '' : ' • nova'}</small>
          </button>
        </li>)}</ul>}
    </div>}
  </div>;
}
