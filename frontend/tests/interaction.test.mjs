import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api/client.js';
import { isListed, materialFromApi, ratingLabel, sortCatalog } from '../src/data/catalog.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

function recordingApi() {
  const calls = [];
  const api = createApi(async (url, options) => {
    if (url.endsWith('/auth/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 'tk' });
    calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : undefined, csrf: options.headers['X-CSRF-TOKEN'], type: options.headers['Content-Type'] });
    return options.method === 'DELETE' ? new Response(null, { status: 204 }) : json({ ok: true });
  });
  return { api, calls };
}

test('comentários, avaliação, selo e denúncias usam as rotas certas com CSRF e corpo limpo', async () => {
  const { api, calls } = recordingApi();
  await api.comments('p/1');
  await api.createComment('p1', '  Ótimo material  ');
  await api.updateComment('c1', ' Editado ');
  await api.deleteComment('c1');
  await api.archiveComment('c1');
  await api.setCommentStatus('c1', 'OCULTO');
  await api.rate('p1', '4');
  await api.removeRating('p1');
  await api.setVerified('p1', 1);
  await api.reportPost('p1', { motivo: 'OUTRO', descricao: '  copiado  ' });
  await api.reportComment('c1', { motivo: 'SPAM', descricao: '   ' });
  await api.archivePost('p1');
  assert.deepEqual(calls.map(call => `${call.method} ${call.url}`), [
    'GET /api/postagens/p%2F1/comentarios', 'POST /api/postagens/p1/comentarios', 'PATCH /api/comentarios/c1',
    'DELETE /api/comentarios/c1', 'PATCH /api/comentarios/c1/arquivar', 'PATCH /api/comentarios/c1/status',
    'PUT /api/postagens/p1/avaliacao', 'DELETE /api/postagens/p1/avaliacao', 'PATCH /api/postagens/p1/verificada',
    'POST /api/postagens/p1/denuncias', 'POST /api/comentarios/c1/denuncias', 'PATCH /api/postagens/p1/arquivar',
  ]);
  assert.ok(calls.filter(call => call.method !== 'GET').every(call => call.csrf === 'tk'));
  assert.deepEqual(calls[1].body, { texto: 'Ótimo material' });
  assert.deepEqual(calls[2].body, { texto: 'Editado' });
  assert.deepEqual(calls[5].body, { status: 'OCULTO' });
  assert.deepEqual(calls[6].body, { nota: 4 });
  assert.deepEqual(calls[8].body, { verificada: true });
  assert.deepEqual(calls[9].body, { motivo: 'OUTRO', descricao: 'copiado' });
  assert.deepEqual(calls[10].body, { motivo: 'SPAM', descricao: null });
  assert.equal(calls[11].body, undefined);
  assert.equal(calls[11].type, undefined);
});

test('moderação e notificações', async () => {
  const { api, calls } = recordingApi();
  await api.reports('PENDENTE');
  await api.reports();
  await api.resolveReport('d1', { status: 'ANALISADA', arquivarItem: 'sim' });
  await api.notifications(undefined, true);
  await api.notifications();
  await api.notificationCount();
  await api.markNotificationRead('n1');
  await api.markAllNotificationsRead();
  assert.deepEqual(calls.map(call => `${call.method} ${call.url}`), [
    'GET /api/denuncias?status=PENDENTE', 'GET /api/denuncias', 'PATCH /api/denuncias/d1',
    'GET /api/notificacoes?naoLidas=true', 'GET /api/notificacoes', 'GET /api/notificacoes/contagem',
    'PATCH /api/notificacoes/n1/lida', 'PATCH /api/notificacoes/lidas',
  ]);
  assert.deepEqual(calls[2].body, { status: 'ANALISADA', arquivarItem: true });
});

test('o card recebe média, votos, comentários e sinais de denúncia; ranking e acervo filtram certo', () => {
  const base = { id: 'p1', titulo: 'A', dataCriacao: '2026-10-01T10:00:00', status: 'PUBLICADA', tags: [], anexos: [] };
  const material = materialFromApi({ ...base, pontuacao: 3.5, totalAvaliacoes: 2, scoreRelevancia: 3.78, totalComentarios: 1, possuiDenuncia: true, denunciaPendente: false });
  assert.equal(material.rating, 3.5);
  assert.equal(material.ratingCount, 2);
  assert.equal(material.commentCount, 1);
  assert.equal(material.hasReport, true);
  assert.equal(material.pendingReport, false);
  assert.equal(ratingLabel(material), '3,5 (2 avaliações)');
  assert.equal(ratingLabel(materialFromApi(base)), 'Sem avaliações');

  const antigoBom = materialFromApi({ ...base, id: 'bom', scoreRelevancia: 4.2 });
  const novoSemNota = materialFromApi({ ...base, id: 'novo', dataCriacao: '2026-11-01T10:00:00' });
  assert.deepEqual(sortCatalog([antigoBom, novoSemNota]).map(item => item.id), ['novo', 'bom']);
  assert.deepEqual(sortCatalog([novoSemNota, antigoBom], 'relevancia').map(item => item.id), ['bom', 'novo']);

  assert.equal(isListed(materialFromApi({ ...base, status: 'SUSPENSA' })), false);
  assert.equal(isListed(materialFromApi({ ...base, status: 'ARQUIVADA' })), false);
  // Rascunho é privado: no acervo geral, só o autor vê o próprio (o admin recebe da API, mas não lista os alheios).
  const rascunho = materialFromApi({ ...base, status: 'RASCUNHO', autorId: 'autor1' });
  assert.equal(isListed(rascunho, { id: 'autor1', perfil: 'ALUNO' }), true);
  assert.equal(isListed(rascunho, { id: 'outro', perfil: 'ALUNO' }), false);
  assert.equal(isListed(rascunho, { id: 'admin1', perfil: 'ADMIN' }), false);
  assert.equal(isListed(rascunho), false);
  assert.equal(isListed(materialFromApi({ ...base, status: 'PUBLICADA' }), { id: 'outro' }), true);
});
