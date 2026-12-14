import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api/client.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

test('login usa formulário, cookie e CSRF; logout busca um token novo', async () => {
  const calls = [];
  const replies = [json({ headerName: 'X-CSRF-TOKEN', token: 'antes' }), new Response(null, { status: 204, headers: { 'Content-Type': 'application/json' } }), json({ id: 'aluno', nome: 'Ana' }), json({ headerName: 'X-CSRF-TOKEN', token: 'depois' }), new Response(null, { status: 204 })];
  const api = createApi(async (url, options) => { calls.push({ url, ...options }); return replies.shift(); });
  assert.equal((await api.login(' ana@example.invalid ', 'a&b+ç= ')).id, 'aluno');
  await api.logout();
  assert.deepEqual(calls.map(call => call.url), ['/api/auth/csrf', '/api/auth/login', '/api/auth/me', '/api/auth/csrf', '/api/auth/logout']);
  assert.ok(calls.every(call => call.credentials === 'include' && call.cache === 'no-store'));
  assert.equal(calls[1].headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(calls[1].headers['X-CSRF-TOKEN'], 'antes');
  assert.equal(calls[1].body.get('senha'), 'a&b+ç= ');
  assert.equal(calls[1].body.get('email'), 'ana@example.invalid');
  assert.equal(calls[4].headers['X-CSRF-TOKEN'], 'depois');
});

test('cadastro envia apenas os campos permitidos, com semestre numérico', async () => {
  let body;
  const api = createApi(async (url, options) => {
    if (url.endsWith('/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 'token' });
    assert.equal(options.headers['X-CSRF-TOKEN'], 'token');
    body = JSON.parse(options.body);
    return json({ id: 'novo' }, 201);
  });
  await api.register({ nome: ' Ana ', email: ' ana@example.invalid ', senha: ' senha ', matricula: ' 42 ', semestreAtual: '3', perfil: 'ADMIN', confirmacao: ' senha ' });
  assert.deepEqual(body, { nome: 'Ana', email: 'ana@example.invalid', senha: ' senha ', matricula: '42', semestreAtual: 3 });
});

test('preserva status 401/409 e rejeita HTML, rede indisponível e CSRF inválido', async () => {
  for (const status of [401, 409]) {
    await assert.rejects(createApi(async () => json({ mensagem: 'Erro esperado' }, status)).me(), error => error.status === status && error.message === 'Erro esperado');
  }
  await assert.rejects(createApi(async () => new Response('<html>fallback</html>', { headers: { 'Content-Type': 'text/html' } })).me(), /resposta inválida/);
  await assert.rejects(createApi(async () => { throw new TypeError('fetch failed'); }).me(), /conectar ao servidor/);
  let requests = 0;
  await assert.rejects(createApi(async () => { requests++; return json({}); }).login('a@b.com', 'senha'), /sessão segura/);
  assert.equal(requests, 1);
});

test('não repete automaticamente operações recusadas por CSRF', async () => {
  let requests = 0;
  const api = createApi(async url => {
    requests++;
    return url.endsWith('/csrf') ? json({ headerName: 'X-CSRF-TOKEN', token: 'token' }) : json({ mensagem: 'CSRF inválido' }, 403);
  });
  await assert.rejects(api.login('a@b.com', 'senha'), error => error.status === 403);
  assert.equal(requests, 2);
});

test('publicação envia multipart com CSRF sem fixar Content-Type; conteúdos codificam o ID', async () => {
  const calls = [];
  const api = createApi(async (url, options) => {
    calls.push({ url, ...options });
    if (url.endsWith('/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 'token' });
    return url.startsWith('/api/postagens') ? json({ id: 'p1', titulo: 'Lista' }, 201) : json([]);
  });
  const form = new FormData();
  form.append('arquivos', new File(['%PDF'], 'a.pdf'));
  assert.equal((await api.publish(form)).id, 'p1');
  const sent = calls.find(call => call.url === '/api/postagens');
  assert.equal(sent.method, 'POST');
  assert.equal(sent.body, form);
  assert.equal(sent.headers['X-CSRF-TOKEN'], 'token');
  assert.equal(sent.headers['Content-Type'], undefined);
  await api.contents('a b&c');
  await api.tags();
  assert.deepEqual(calls.slice(-2).map(call => call.url), ['/api/conteudos?disciplinaId=a%20b%26c', '/api/tags']);
});

test('editar e excluir postagem usam PATCH/DELETE com CSRF e ID codificado', async () => {
  const calls = [];
  const api = createApi(async (url, options) => {
    calls.push({ url, ...options });
    if (url.endsWith('/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 'token' });
    return options.method === 'DELETE' ? new Response(null, { status: 204 }) : json({ id: 'p 1', titulo: 'Novo' });
  });
  assert.equal((await api.updatePost('p 1', { titulo: ' Novo ', descricao: '  ' })).titulo, 'Novo');
  assert.equal(await api.deletePost('p 1'), null);
  const [patch, remove] = calls.filter(call => !call.url.endsWith('/csrf'));
  assert.deepEqual([patch.method, patch.url, remove.method, remove.url], ['PATCH', '/api/postagens/p%201', 'DELETE', '/api/postagens/p%201']);
  assert.deepEqual(JSON.parse(patch.body), { titulo: 'Novo', descricao: null });
  assert.equal(patch.headers['Content-Type'], 'application/json');
  assert.ok([patch, remove].every(call => call.headers['X-CSRF-TOKEN'] === 'token'));
});

test('filtros de postagens e buscas montam a query do backend', async () => {
  const urls = [];
  const api = createApi(async url => { urls.push(url); return json([]); });
  await api.posts();
  await api.posts({}, { tagId: 't&1' });
  await api.disciplines({}, ' cálculo ');
  await api.tagByName(' java ');
  await api.post('x');
  assert.deepEqual(urls, ['/api/postagens', '/api/postagens?tagId=t%261', '/api/disciplinas?nome=c%C3%A1lculo', '/api/tags/busca?nome=java', '/api/postagens/x']);
});

test('cadastros de tag, conteúdo, disciplina e professor enviam os DTOs do backend', async () => {
  const sent = {};
  const api = createApi(async (url, options) => {
    if (url.endsWith('/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 'token' });
    sent[url] = JSON.parse(options.body);
    return json({ id: 'novo' }, 201);
  });
  await api.createTag(' Prova ');
  await api.createContent({ titulo: ' AVL ', descricao: '', ordem: '2', disciplinaId: 'd1' });
  await api.createDiscipline({ nome: ' Cálculo ', codigo: ' MAT1 ', descricao: '', cargaHoraria: '60', periodo: '2' });
  await api.registerProfessor({ nome: ' Ana ', email: ' ana@example.invalid ', senha: ' s ', registro: ' R1 ', titulacao: '', confirmacao: ' s ' });
  assert.deepEqual(sent, {
    '/api/tags': { nome: 'Prova' },
    '/api/conteudos': { titulo: 'AVL', descricao: null, ordem: 2, disciplinaId: 'd1' },
    '/api/disciplinas': { nome: 'Cálculo', codigo: 'MAT1', descricao: null, cargaHoraria: 60, periodo: 2 },
    '/api/auth/cadastro/professor': { nome: 'Ana', email: 'ana@example.invalid', senha: ' s ', registro: 'R1', titulacao: null },
  });
});
