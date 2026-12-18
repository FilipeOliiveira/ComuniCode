import { test, expect } from '@playwright/test';

const user = { id: 'aluno1', nome: 'Ana Silva', email: 'ana@example.invalid', perfil: 'ALUNO', ativo: true };
const posts = [
  { id: 'p1', titulo: 'Árvores em Java', descricao: 'Algoritmos e coleções', autorId: 'prof1', autorNome: 'Geraldo Braz', autorPerfil: 'PROFESSOR', disciplinaId: 'd1', disciplinaNome: 'Programação', conteudoTitulo: 'Coleções', status: 'PUBLICADA', dataCriacao: '2026-10-29T10:00:00', verificada: false, tags: [{ nome: 'Java' }], anexos: [
    { id: 'a1', nome: 'Resumo.pdf', tipo: 'PDF', url: 'https://example.invalid/resumo.pdf', tamanho: 1024 },
    { id: 'a2', nome: 'Aula.mp4', tipo: 'VIDEO', url: 'https://example.invalid/aula.mp4', tamanho: 2048 },
  ] },
  { id: 'p2', titulo: 'Meu resumo de cálculo', descricao: 'Derivadas', autorId: user.id, autorNome: user.nome, autorPerfil: 'ALUNO', disciplinaId: 'd2', disciplinaNome: 'Cálculo', conteudoTitulo: 'Derivadas', status: 'RASCUNHO', dataCriacao: '2026-10-29T11:00:00', verificada: false, tags: [], anexos: [] },
];

async function mockApi(page, authenticated = false, perfil = 'ALUNO') {
  const state = { authenticated, token: 'antes', posts, unavailable: false, catalogError: false, logoutError: false, registration: null,
    tags: [{ id: 't1', nome: 'Java' }, { id: 't2', nome: 'Algoritmos' }], published: null, publishError: false,
    me: { ...user, perfil }, created: {}, edited: null, deleted: null, deleteError: false,
    comments: [{ id: 'k1', postagemId: 'p1', autorId: 'prof1', autorNome: 'Geraldo Braz', autorPerfil: 'PROFESSOR', texto: 'Revisem o capítulo 3.', dataCriacao: '2026-10-30T09:00:00', status: 'ATIVO', editado: false, podeEditar: false, podeExcluir: false, podeArquivar: false, possuiDenuncia: false, denunciaPendente: false }],
    rating: { postagemId: 'p1', media: 0, totalAvaliacoes: 0, minhaNota: null, scoreRelevancia: 0, verificada: false },
    rated: null, commented: null, reported: null, archived: null, resolved: null, viewed: [],
    reports: [{ id: 'r1', alvo: 'POSTAGEM', postagemId: 'p1', postagemTitulo: 'Árvores em Java', itemStatus: 'SUSPENSA', autorItemNome: 'Geraldo Braz', denuncianteNome: 'Bia', motivo: 'PLAGIO', descricao: 'Copiado do livro', dataCriacao: '2026-10-31T10:00:00', status: 'PENDENTE', visualizadores: 10, denunciantes: 8, percentual: 0.8 }],
    notifications: [{ id: 'n1', tipo: 'NOVO_COMENTARIO', mensagem: 'Geraldo Braz comentou em “Meu resumo de cálculo”.', postagemId: 'p2', lida: false, dataCriacao: '2026-10-31T08:00:00' },
      { id: 'n2', tipo: 'NOVA_AVALIACAO', mensagem: 'Seu material recebeu nota 5.', postagemId: 'p2', lida: true, dataCriacao: '2026-10-30T08:00:00' }],
    readAll: false };
  if (authenticated) await page.context().addCookies([{ name: 'JSESSIONID', value: 'logged', url: 'http://127.0.0.1:4173', httpOnly: true, sameSite: 'Lax' }]);
  await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = await request.allHeaders();
    const reply = (status, data, extra = {}) => route.fulfill({ status, headers: { 'content-type': 'application/json', ...extra }, body: status === 204 ? '' : JSON.stringify(data) });
    const hasSession = state.authenticated && headers.cookie?.includes('JSESSIONID=logged');
    if (state.unavailable) return reply(503, {});
    if (path === '/api/auth/csrf') return reply(200, { headerName: 'X-CSRF-TOKEN', token: state.token });
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method()) && headers['x-csrf-token'] !== state.token) return reply(403, { mensagem: 'CSRF inválido' });
    if (path === '/api/auth/login') {
      const data = new URLSearchParams(request.postData());
      if (data.get('email') !== user.email || data.get('senha') !== 'senha-teste') return reply(401, { mensagem: 'Credenciais invalidas.' });
      expect(headers['content-type']).toContain('application/x-www-form-urlencoded');
      state.authenticated = true;
      state.token = 'depois';
      return reply(204, null, { 'set-cookie': 'JSESSIONID=logged; Path=/; HttpOnly; SameSite=Lax' });
    }
    if (path === '/api/auth/cadastro/aluno') {
      const data = request.postDataJSON();
      if (data.email === 'existente@example.invalid') return reply(409, { mensagem: 'Ja existe um usuario cadastrado com este e-mail.' });
      state.registration = data;
      return reply(201, user);
    }
    if (path === '/api/auth/logout') {
      if (state.logoutError) return reply(503, {});
      state.authenticated = false;
      state.token = 'apos-logout';
      return reply(204, null, { 'set-cookie': 'JSESSIONID=; Path=/; Max-Age=0' });
    }
    if (!hasSession) return reply(401, { mensagem: 'Autenticacao necessaria.' });
    if (path === '/api/auth/me') return reply(200, state.me);
    if (state.catalogError) return reply(503, {});
    const create = (key, data) => { state.created[key] = data; return reply(201, { id: `novo-${key}`, ...data }); };
    if (request.method() === 'POST' && path === '/api/tags') return create('tag', request.postDataJSON());
    if (request.method() === 'POST' && path === '/api/conteudos') return create('conteudo', request.postDataJSON());
    if (request.method() === 'POST' && path === '/api/disciplinas') {
      if (state.me.perfil !== 'ADMIN') return reply(403, { mensagem: 'Acesso negado ou token CSRF invalido.' });
      return create('disciplina', request.postDataJSON());
    }
    if (request.method() === 'POST' && path === '/api/auth/cadastro/professor') return create('professor', request.postDataJSON());
    if (path === '/api/disciplinas') return reply(200, [{ id: 'd1', nome: 'Programação' }, { id: 'd2', nome: 'Cálculo' }]);
    if (path === '/api/tags') return reply(200, state.tags);
    if (path === '/api/conteudos') return reply(200, new URL(request.url()).searchParams.get('disciplinaId') === 'd1' ? [{ id: 'c2', titulo: 'Grafos', ordem: 2, disciplinaId: 'd1' }, { id: 'c1', titulo: 'Coleções', ordem: 1, disciplinaId: 'd1' }] : []);
    if (path === '/api/postagens' && request.method() === 'POST') {
      const body = request.postDataBuffer().toString('latin1');
      expect(headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
      state.published = body;
      if (state.publishError) return reply(503, { status: 503, mensagem: 'Nao foi possivel salvar o arquivo. Tente novamente.' });
      const created = { id: 'p3', titulo: 'Lista de grafos', descricao: 'Exercícios', autorId: user.id, autorNome: user.nome, autorPerfil: 'ALUNO', disciplinaId: 'd1', disciplinaNome: 'Programação', conteudoTitulo: 'Grafos', status: 'PUBLICADA', dataCriacao: '2026-11-16T12:00:00', verificada: false, tags: [{ nome: 'Java' }], anexos: [{ id: 'a3', nome: 'lista.pdf', tipo: 'PDF', url: '/api/anexos/123e4567-e89b-12d3-a456-426614174000/arquivo', tamanho: 9 }] };
      state.posts = [created, ...state.posts];
      return reply(201, created);
    }
    const postId = path.match(/^\/api\/postagens\/([^/]+)$/)?.[1];
    if (postId && request.method() === 'PATCH') {
      state.edited = request.postDataJSON();
      const updated = { ...state.posts.find(post => post.id === postId), ...state.edited };
      state.posts = state.posts.map(post => post.id === postId ? updated : post);
      return reply(200, updated);
    }
    if (postId && request.method() === 'DELETE') {
      if (state.deleteError) return reply(403, { status: 403, mensagem: 'Acesso negado: Você não tem permissão para excluir esta postagem.' });
      state.deleted = postId;
      state.posts = state.posts.filter(post => post.id !== postId);
      return reply(204, null);
    }
    if (postId && request.method() === 'GET') {
      state.viewed.push(postId);
      const found = state.posts.find(post => post.id === postId);
      return found ? reply(200, found) : reply(404, { status: 404, mensagem: 'Postagem nao encontrada.' });
    }
    const method = request.method();
    const archiveId = path.match(/^\/api\/postagens\/([^/]+)\/arquivar$/)?.[1];
    if (archiveId && method === 'PATCH') {
      state.archived = archiveId;
      const updated = { ...state.posts.find(post => post.id === archiveId), status: 'ARQUIVADA' };
      state.posts = state.posts.map(post => post.id === archiveId ? updated : post);
      return reply(200, updated);
    }
    if (/^\/api\/postagens\/[^/]+\/comentarios$/.test(path)) {
      if (method === 'POST') {
        state.commented = request.postDataJSON();
        state.comments = [...state.comments, { id: `k${state.comments.length + 1}`, postagemId: 'p1', autorId: user.id, autorNome: user.nome, autorPerfil: 'ALUNO', texto: state.commented.texto, dataCriacao: '2026-11-01T10:00:00', status: 'ATIVO', editado: false, podeEditar: true, podeExcluir: true, podeArquivar: true, possuiDenuncia: false, denunciaPendente: false }];
        return reply(201, state.comments.at(-1));
      }
      return reply(200, state.comments);
    }
    if (/^\/api\/postagens\/[^/]+\/avaliacao$/.test(path)) {
      if (method === 'PUT') {
        state.rated = request.postDataJSON();
        state.rating = { ...state.rating, media: state.rated.nota, totalAvaliacoes: 1, minhaNota: state.rated.nota, scoreRelevancia: (9 + state.rated.nota) / 4 };
      }
      return reply(200, state.rating);
    }
    if (/^\/api\/(postagens|comentarios)\/[^/]+\/denuncias$/.test(path) && method === 'POST') {
      state.reported = { path, ...request.postDataJSON() };
      return reply(201, { id: 'r9', status: 'PENDENTE' });
    }
    if (path === '/api/denuncias') return reply(200, new URL(request.url()).searchParams.get('status') === 'PENDENTE' ? state.reports.filter(item => item.status === 'PENDENTE') : state.reports);
    const reportId = path.match(/^\/api\/denuncias\/([^/]+)$/)?.[1];
    if (reportId && method === 'PATCH') {
      state.resolved = request.postDataJSON();
      state.reports = state.reports.map(item => item.id === reportId ? { ...item, status: state.resolved.status } : item);
      return reply(200, state.reports.find(item => item.id === reportId));
    }
    if (path === '/api/notificacoes/contagem') return reply(200, { naoLidas: state.notifications.filter(item => !item.lida).length });
    if (path === '/api/notificacoes') return reply(200, state.notifications);
    if (path === '/api/notificacoes/lidas' && method === 'PATCH') {
      state.readAll = true;
      state.notifications = state.notifications.map(item => ({ ...item, lida: true }));
      return reply(204, null);
    }
    const readId = path.match(/^\/api\/notificacoes\/([^/]+)\/lida$/)?.[1];
    if (readId && method === 'PATCH') {
      state.notifications = state.notifications.map(item => item.id === readId ? { ...item, lida: true } : item);
      return reply(200, state.notifications.find(item => item.id === readId));
    }
    if (path === '/api/postagens') {
      const tagId = new URL(request.url()).searchParams.get('tagId');
      const tagName = state.tags.find(tag => tag.id === tagId)?.nome;
      return reply(200, tagId ? state.posts.filter(post => post.tags.some(tag => tag.nome === tagName)) : state.posts);
    }
    return reply(404, {});
  });
  return state;
}

async function login(page, password = 'senha-teste') {
  await page.getByLabel('E-mail', { exact: true }).fill(user.email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

test('login, filtros combinados, meus materiais, recarga e logout com cookie/CSRF', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await login(page, 'incorreta');
  await expect(page.getByRole('alert')).toContainText('Credenciais invalidas');
  await login(page);
  await expect(page.getByRole('heading', { name: /Olá, Ana/ })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(2);
  await page.screenshot({ path: 'test-results/catalog-desktop.png', fullPage: true });
  await expect(page.getByRole('link', { name: 'Abrir Resumo.pdf (nova aba)', exact: true })).toHaveAttribute('href', 'https://example.invalid/resumo.pdf');
  await expect(page.getByText('Rascunho', { exact: true })).toBeVisible();
  await page.getByLabel('Pesquisar materiais').fill('arvores programacao');
  await page.getByRole('combobox', { name: 'Professor', exact: true }).selectOption('prof1');
  await page.getByRole('combobox', { name: 'Disciplina', exact: true }).selectOption('d1');
  await page.getByRole('button', { name: 'Vídeos', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.getByRole('button', { name: 'Word', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nenhum material encontrado' })).toBeVisible();
  await page.getByRole('link', { name: 'Meus materiais', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('article')).toContainText('Meu resumo de cálculo');
  await page.reload();
  await expect(page.getByRole('article')).toHaveCount(2);
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  expect((await page.context().cookies()).some(cookie => cookie.name === 'JSESSIONID')).toBe(false);
});

test('cadastro valida confirmação, informa conflito e retorna ao login', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Ainda não tenho conta/ }).click();
  await page.getByLabel('Nome completo').fill(user.nome);
  await page.getByLabel('E-mail', { exact: true }).fill('existente@example.invalid');
  await page.getByLabel('Matrícula').fill('20261234');
  await page.getByLabel('Semestre atual').fill('3');
  await page.getByLabel('Senha', { exact: true }).fill('senha-teste');
  await page.getByLabel('Confirmar senha').fill('diferente');
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('As senhas não coincidem.');
  expect(state.registration).toBe(null);
  await page.getByLabel('Confirmar senha').fill('senha-teste');
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Ja existe');
  await page.getByLabel('E-mail', { exact: true }).fill(user.email);
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Cadastro concluído');
  expect(state.registration).toEqual({ nome: user.nome, email: user.email, matricula: '20261234', semestreAtual: 3, senha: 'senha-teste' });
  await expect(page.getByLabel('Senha', { exact: true })).toHaveValue('');
  await login(page);
  await expect(page.getByRole('article')).toHaveCount(2);
});

test('sessão expirada limpa o acervo e solicita novo login', async ({ page }) => {
  const state = await mockApi(page, true);
  await page.goto('/');
  await expect(page.getByRole('article')).toHaveCount(2);
  state.authenticated = false;
  await page.getByRole('button', { name: 'Atualizar acervo' }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Sua sessão expirou');
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('diferencia servidor indisponível, falha de listagem e acervo vazio', async ({ page }) => {
  const state = await mockApi(page, true);
  state.unavailable = true;
  await page.goto('/');
  await expect(page.getByRole('alert')).toBeVisible();
  state.unavailable = false;
  state.catalogError = true;
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByRole('heading', { name: /Olá, Ana/ })).toBeVisible();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('O acervo ainda está vazio')).toHaveCount(0);
  state.catalogError = false;
  state.posts = [];
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByRole('heading', { name: 'O acervo ainda está vazio' })).toBeVisible();
  state.logoutError = true;
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível sair');
  await expect(page.getByRole('heading', { name: /Olá, Ana/ })).toBeVisible();
});

test('login e catálogo cabem na tela de celular', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/login-mobile.png', fullPage: true });
  await login(page);
  await expect(page.getByRole('article')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/catalog-mobile.png', fullPage: true });
});

test('publica material com arquivo real, valida antes de enviar e mostra no acervo', async ({ page }) => {
  const state = await mockApi(page, true);
  await page.goto('/');
  await expect(page.getByRole('article')).toHaveCount(2);
  await page.getByRole('button', { name: 'Enviar material' }).click();
  const dialog = page.getByRole('dialog', { name: 'Enviar material' });
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: 'Publicar material' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Informe o título do material.');
  await dialog.getByLabel('Escolha ou arraste até 5 arquivos').setInputFiles({ name: 'programa.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await expect(dialog.getByRole('alert')).toContainText('Formato não permitido');

  await dialog.getByLabel('Título do material').fill('Lista de grafos');
  await dialog.getByLabel('Descrição').fill('Exercícios');
  await expect(dialog.getByRole('combobox', { name: 'Conteúdo' })).toBeDisabled();
  await dialog.getByRole('combobox', { name: 'Disciplina' }).selectOption('d2');
  await expect(dialog.getByText('Esta disciplina ainda não tem conteúdos')).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Disciplina' }).selectOption('d1');
  await expect(dialog.getByRole('combobox', { name: 'Conteúdo' }).locator('option')).toHaveText(['Selecione um conteúdo', 'Coleções', 'Grafos']);
  await dialog.getByRole('combobox', { name: 'Conteúdo' }).selectOption('c2');
  await dialog.getByLabel('Escolha ou arraste até 5 arquivos').setInputFiles({ name: 'lista.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') });
  await expect(dialog.getByRole('list', { name: 'Arquivos selecionados' })).toContainText('lista.pdf');
  await dialog.getByRole('button', { name: 'Publicar material' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Escolha pelo menos uma tag.');
  expect(state.published).toBe(null);

  await dialog.getByRole('button', { name: 'Java', exact: true }).click();
  state.publishError = true;
  await dialog.getByRole('button', { name: 'Publicar material' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Não foi possível concluir a solicitação. Tente novamente.');
  state.publishError = false;
  await dialog.getByRole('button', { name: 'Publicar material' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'foi publicado' })).toContainText('Lista de grafos');
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Abrir lista.pdf (nova aba)', exact: true })).toHaveAttribute('href', '/api/anexos/123e4567-e89b-12d3-a456-426614174000/arquivo');
  expect(state.published).toContain('name="dados"');
  expect(state.published).toContain('"conteudoId":"c2"');
  expect(state.published).toContain('"tagsIds":["t1"]');
  expect(state.published).toContain('filename="lista.pdf"');
  expect(state.published).toContain('%PDF-1.7');
});

test('sem tags cadastradas o formulário explica e não deixa publicar', async ({ page }) => {
  const state = await mockApi(page, true);
  state.tags = [];
  await page.goto('/');
  await page.getByRole('button', { name: 'Enviar material' }).click();
  const dialog = page.getByRole('dialog', { name: 'Enviar material' });
  await expect(dialog.getByText('Nenhuma tag cadastrada')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Publicar material' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('autor edita e exclui o próprio material; filtro por tag consulta o backend', async ({ page }) => {
  const state = await mockApi(page, true);
  await page.goto('/');
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Editar Árvores em Java' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cadastros' })).toHaveCount(0);

  const tagRequest = page.waitForRequest(request => request.url().includes('/api/postagens?tagId=t1'));
  await page.getByRole('combobox', { name: 'Tag', exact: true }).selectOption('t1');
  await tagRequest;
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('article')).toContainText('Árvores em Java');
  await page.getByRole('button', { name: 'Limpar filtros' }).first().click();
  await expect(page.getByRole('article')).toHaveCount(2);

  await page.getByRole('button', { name: 'Editar Meu resumo de cálculo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar material' });
  await dialog.getByLabel('Título do material').fill('  ');
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Informe o título do material.');
  await dialog.getByLabel('Título do material').fill('Resumo de derivadas');
  await dialog.getByLabel('Descrição').fill('Regras da cadeia');
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.edited).toEqual({ titulo: 'Resumo de derivadas', descricao: 'Regras da cadeia' });
  await expect(page.getByRole('article').filter({ hasText: 'Resumo de derivadas' })).toContainText('Regras da cadeia');

  state.deleteError = true;
  await page.getByRole('button', { name: 'Excluir Resumo de derivadas' }).click();
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(page.getByRole('article').filter({ hasText: 'Resumo de derivadas' }).getByRole('alert')).toContainText('Acesso negado');
  state.deleteError = false;
  await page.getByRole('button', { name: 'Excluir Resumo de derivadas' }).click();
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  expect(state.deleted).toBe('p2');
  await expect(page.getByRole('status').filter({ hasText: 'foi excluído' })).toContainText('Resumo de derivadas');
});

test('administrador cadastra tag, conteúdo, disciplina e professor', async ({ page }) => {
  const state = await mockApi(page, true, 'ADMIN');
  await page.goto('/');
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Editar Árvores em Java' })).toBeVisible();
  await page.getByRole('button', { name: 'Cadastros' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cadastros' });

  await dialog.getByLabel('Nome da tag').fill(' Prova ');
  await dialog.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Tag “Prova” cadastrada');
  expect(state.created.tag).toEqual({ nome: 'Prova' });

  await dialog.getByRole('button', { name: 'Conteúdo', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Disciplina' }).selectOption('d1');
  await dialog.getByLabel('Título do conteúdo').fill('Grafos');
  await dialog.getByLabel('Ordem na disciplina').fill('3');
  await dialog.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Conteúdo “Grafos” cadastrado');
  expect(state.created.conteudo).toEqual({ titulo: 'Grafos', descricao: null, ordem: 3, disciplinaId: 'd1' });

  await dialog.getByRole('button', { name: 'Disciplina', exact: true }).click();
  await dialog.getByLabel('Nome').fill('Compiladores');
  await dialog.getByLabel('Código').fill('COMP1');
  await dialog.getByLabel('Período').fill('6');
  await dialog.getByLabel('Carga horária (h)').fill('60');
  await dialog.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Disciplina “Compiladores” cadastrada');
  expect(state.created.disciplina).toEqual({ nome: 'Compiladores', codigo: 'COMP1', descricao: null, cargaHoraria: 60, periodo: 6 });

  await dialog.getByRole('button', { name: 'Professor', exact: true }).click();
  await dialog.getByLabel('Nome completo').fill('Simara Rocha');
  await dialog.getByLabel('E-mail').fill('simara@example.invalid');
  await dialog.getByLabel('Registro').fill('P-77');
  await dialog.getByLabel('Senha inicial').fill('senha-prof');
  await dialog.getByLabel('Confirmar senha').fill('outra');
  await dialog.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('As senhas não coincidem.');
  await dialog.getByLabel('Confirmar senha').fill('senha-prof');
  await dialog.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Simara Rocha cadastrado');
  expect(state.created.professor).toEqual({ nome: 'Simara Rocha', email: 'simara@example.invalid', senha: 'senha-prof', registro: 'P-77', titulacao: null });
});

test('professor vê apenas os cadastros de tag e conteúdo', async ({ page }) => {
  await mockApi(page, true, 'PROFESSOR');
  await page.goto('/');
  await page.getByRole('button', { name: 'Cadastros' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cadastros' });
  await expect(dialog.getByRole('group', { name: 'O que cadastrar' }).getByRole('button')).toHaveText(['Tag', 'Conteúdo']);
});

test('aluno abre o material, avalia, comenta, denuncia e usa o sino de notificações', async ({ page }) => {
  const state = await mockApi(page, true);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Notificações (1 não lida)' })).toBeVisible();
  await page.getByRole('button', { name: 'Detalhes de Árvores em Java' }).click();
  const dialog = page.getByRole('dialog', { name: 'Árvores em Java' });
  await expect(dialog.getByRole('list', { name: 'Comentários' })).toContainText('Revisem o capítulo 3.');
  expect(state.viewed).toContain('p1');

  await dialog.getByRole('button', { name: 'Dar nota 4' }).click();
  await expect(dialog.getByRole('status')).toContainText('Sua nota 4 foi registrada');
  expect(state.rated).toEqual({ nota: 4 });
  await expect(dialog.getByRole('button', { name: 'Dar nota 4' })).toHaveAttribute('aria-pressed', 'true');

  await dialog.getByRole('button', { name: 'Publicar comentário' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Escreva o comentário.');
  await dialog.getByLabel('Escreva um comentário').fill('  Muito útil, obrigado!  ');
  await dialog.getByRole('button', { name: 'Publicar comentário' }).click();
  await expect(dialog.getByRole('list', { name: 'Comentários' })).toContainText('Muito útil, obrigado!');
  expect(state.commented).toEqual({ texto: 'Muito útil, obrigado!' });

  await dialog.getByRole('button', { name: 'Denunciar material' }).click();
  const form = dialog.getByRole('form', { name: 'Denunciar material' });
  await form.getByRole('combobox', { name: 'Motivo' }).selectOption('OUTRO');
  await form.getByRole('button', { name: 'Enviar denúncia' }).click();
  await expect(form.getByText('Descreva o problema')).toBeVisible();
  expect(state.reported).toBe(null);
  await form.getByLabel(/Detalhes/).fill('Arquivo corrompido');
  await form.getByRole('button', { name: 'Enviar denúncia' }).click();
  await expect(dialog.getByRole('status')).toContainText('Denúncia enviada');
  expect(state.reported).toEqual({ path: '/api/postagens/p1/denuncias', motivo: 'OUTRO', descricao: 'Arquivo corrompido' });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('article').filter({ hasText: 'Árvores em Java' })).toContainText('4,0 (1 avaliação)');
  await expect(page.getByRole('article').filter({ hasText: 'Árvores em Java' })).toContainText('2 comentários');

  await page.getByRole('button', { name: 'Notificações (1 não lida)' }).click();
  const panel = page.getByRole('region', { name: 'Lista de notificações' });
  await expect(panel).toContainText('Geraldo Braz comentou');
  await panel.getByRole('button', { name: 'Marcar todas como lidas' }).click();
  await expect.poll(() => state.readAll).toBe(true);
  await expect(page.getByRole('button', { name: 'Notificações', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: /Seu material recebeu nota 5/ }).click();
  await expect(page.getByRole('dialog', { name: 'Meu resumo de cálculo' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Meu resumo de cálculo' })).toContainText('Você não pode avaliar o próprio material');
});

test('o próprio material ordena por relevância, avisa sobre suspensão e é arquivado em vez de excluído', async ({ page }) => {
  const state = await mockApi(page, true);
  state.posts = [
    { ...posts[0], scoreRelevancia: 4.2, pontuacao: 4.5, totalAvaliacoes: 3 },
    { ...posts[1], status: 'SUSPENSA', possuiDenuncia: true, denunciaPendente: true },
    { ...posts[1], id: 'p4', titulo: 'Lista antiga', status: 'PUBLICADA', dataCriacao: '2026-11-02T10:00:00', possuiDenuncia: true, denunciaPendente: false },
  ];
  await page.goto('/');
  await expect(page.getByText(/Seu material “Meu resumo de cálculo” foi suspenso/)).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('article').first()).toContainText('Lista antiga');
  await page.getByRole('combobox', { name: 'Ordenar por' }).selectOption('relevancia');
  await expect(page.getByRole('article').first()).toContainText('Árvores em Java');

  const old = page.getByRole('article').filter({ hasText: 'Lista antiga' });
  // O autor continua vendo o aviso escrito para ele, sem o atalho de moderação.
  await expect(old).toContainText('Este material recebeu denúncia: não pode ser excluído, mas pode ser arquivado.');
  await expect(old.getByRole('button', { name: /Analisar denúncia/ })).toHaveCount(0);
  await expect(old.getByRole('button', { name: 'Excluir Lista antiga' })).toHaveCount(0);
  await expect(old.getByRole('button', { name: 'Editar Lista antiga' })).toBeVisible();
  await old.getByRole('button', { name: 'Arquivar e publicar nova versão de Lista antiga' }).click();
  await old.getByRole('button', { name: 'Arquivar e continuar' }).click();
  await expect.poll(() => state.archived).toBe('p4');
  const publish = page.getByRole('dialog', { name: 'Enviar material' });
  await expect(publish.getByLabel('Título do material')).toHaveValue('Lista antiga');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('article')).toHaveCount(1);

  await page.getByRole('link', { name: 'Meus materiais', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  const suspended = page.getByRole('article').filter({ hasText: 'Meu resumo de cálculo' });
  await expect(suspended).toContainText('Suspensa');
  await expect(suspended.getByRole('button', { name: 'Editar Meu resumo de cálculo' })).toHaveCount(0);
  await suspended.getByRole('button', { name: 'Arquivar Meu resumo de cálculo' }).click();
  await suspended.getByRole('button', { name: 'Confirmar arquivamento' }).click();
  await expect(suspended).toContainText('Arquivada');
  await expect.poll(() => state.archived).toBe('p2');
  await expect(page.getByText(/foi suspenso/)).toHaveCount(0);
});

test('administrador resolve denúncia na fila de moderação e oculta comentário', async ({ page }) => {
  const state = await mockApi(page, true, 'ADMIN');
  await page.goto('/');
  await page.getByRole('button', { name: 'Moderação' }).click();
  const dialog = page.getByRole('dialog', { name: 'Moderação' });
  const list = dialog.getByRole('list', { name: 'Denúncias' });
  await expect(list).toContainText('8 de 10 pessoas que viram denunciaram (80%)');
  await expect(list).toContainText('Situação do item: Suspenso');
  await list.getByRole('button', { name: 'Rejeitar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Denúncia rejeitada');
  expect(state.resolved).toEqual({ status: 'REJEITADA', arquivarItem: false });
  await expect(dialog.getByText('Nenhuma denúncia pendente.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Todas' }).click();
  await expect(list).toContainText('Rejeitada');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Detalhes de Árvores em Java' }).click();
  const detail = page.getByRole('dialog', { name: 'Árvores em Java' });
  await expect(detail.getByRole('button', { name: 'Marcar como verificado' })).toBeVisible();
  const comments = detail.getByRole('list', { name: 'Comentários' });
  await expect(comments.getByRole('button', { name: 'Ocultar' })).toBeVisible();
});

test('administrador vê no card que a denúncia cabe a ele e abre a moderação dali', async ({ page }) => {
  const state = await mockApi(page, true, 'ADMIN');
  state.posts = [
    { ...posts[0], possuiDenuncia: true, denunciaPendente: true },
    { ...posts[0], id: 'p5', titulo: 'Material já analisado', possuiDenuncia: true, denunciaPendente: false },
  ];
  await page.goto('/');
  const pending = page.getByRole('article').filter({ hasText: 'Árvores em Java' });
  await expect(pending).toContainText('Denúncia pendente: cabe a você analisá-la em Moderação.');
  await expect(pending).not.toContainText('enquanto ela estiver em análise');
  const analyzed = page.getByRole('article').filter({ hasText: 'Material já analisado' });
  await expect(analyzed).toContainText('Já recebeu denúncia: fica no histórico de moderação');
  await expect(analyzed.getByRole('button', { name: /Analisar denúncia/ })).toHaveCount(0);
  await pending.getByRole('button', { name: 'Analisar denúncia de Árvores em Java' }).click();
  await expect(page.getByRole('dialog', { name: 'Moderação' })).toBeVisible();
});
