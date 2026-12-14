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
    me: { ...user, perfil }, created: {}, edited: null, deleted: null, deleteError: false };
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
    if (['POST', 'PATCH', 'DELETE'].includes(request.method()) && headers['x-csrf-token'] !== state.token) return reply(403, { mensagem: 'CSRF inválido' });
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
