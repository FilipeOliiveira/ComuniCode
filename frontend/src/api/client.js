export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function createApi(fetcher = (...args) => fetch(...args)) {
  async function request(path, { headers, ...options } = {}) {
    let response;
    try {
      response = await fetcher(`/api${path}`, {
        ...options, credentials: 'include', cache: 'no-store',
        headers: { Accept: 'application/json', ...headers },
      });
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw new ApiError('Não foi possível conectar ao servidor. Tente novamente.');
    }
    let data = null;
    if (response.status !== 204 && response.headers.get('content-type')?.includes('application/json')) {
      try { data = await response.json(); }
      catch { throw new ApiError('O servidor retornou uma resposta inválida.', response.status); }
    }
    if (!response.ok) {
      const fallback = response.status === 401 ? 'E-mail ou senha inválidos.'
        : response.status === 403 ? 'Sua sessão mudou ou você não tem permissão. Tente novamente.'
        : 'Não foi possível concluir a solicitação. Tente novamente.';
      throw new ApiError(response.status < 500 && typeof data?.mensagem === 'string' ? data.mensagem : fallback, response.status);
    }
    if (response.status !== 204 && data === null) throw new ApiError('O servidor retornou uma resposta inválida.', response.status);
    return data;
  }

  async function send(method, path, body, contentType) {
    // Login/logout renovam a sessão/CSRF. Cada ação obtém um token atual.
    const csrf = await request('/auth/csrf');
    if (!csrf?.headerName || !csrf?.token) throw new ApiError('Não foi possível iniciar uma sessão segura. Tente novamente.');
    return request(path, { method, body,
      headers: { [csrf.headerName]: csrf.token, ...(contentType ? { 'Content-Type': contentType } : {}) } });
  }

  const post = (path, body, contentType) => send('POST', path, body, contentType);
  const postJson = (path, data) => post(path, JSON.stringify(data), 'application/json');
  const text = value => (typeof value === 'string' ? value.trim() : value) || null;
  const integer = value => (value === '' || value === null || value === undefined ? null : Number(value));
  const query = params => {
    const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();
    return search ? `?${search}` : '';
  };

  return {
    me: options => request('/auth/me', options),
    async login(email, senha) {
      await post('/auth/login', new URLSearchParams({ email: email.trim(), senha }), 'application/x-www-form-urlencoded');
      return request('/auth/me');
    },
    register: data => post('/auth/cadastro/aluno', JSON.stringify({
      nome: data.nome.trim(), email: data.email.trim(), senha: data.senha,
      matricula: data.matricula.trim(), semestreAtual: Number(data.semestreAtual),
    }), 'application/json'),
    logout: () => post('/auth/logout'),
    // Apenas ADMIN (SecurityConfig).
    registerProfessor: data => postJson('/auth/cadastro/professor', {
      nome: data.nome.trim(), email: data.email.trim(), senha: data.senha,
      registro: data.registro.trim(), titulacao: text(data.titulacao),
    }),

    // Sem "nome" lista todas; com "nome" usa a busca do backend.
    disciplines: (options, nome) => request(`/disciplinas${query({ nome: nome?.trim() })}`, options),
    discipline: (id, options) => request(`/disciplinas/${encodeURIComponent(id)}`, options),
    // Apenas ADMIN.
    createDiscipline: data => postJson('/disciplinas', {
      nome: data.nome.trim(), codigo: data.codigo.trim(), descricao: text(data.descricao),
      cargaHoraria: integer(data.cargaHoraria), periodo: integer(data.periodo),
    }),

    contents: (disciplineId, options) => request(`/conteudos?disciplinaId=${encodeURIComponent(disciplineId)}`, options),
    content: (id, options) => request(`/conteudos/${encodeURIComponent(id)}`, options),
    // ADMIN ou PROFESSOR.
    createContent: data => postJson('/conteudos', {
      titulo: data.titulo.trim(), descricao: text(data.descricao), ordem: integer(data.ordem), disciplinaId: data.disciplinaId,
    }),

    tags: options => request('/tags', options),
    tagByName: (nome, options) => request(`/tags/busca${query({ nome: nome.trim() })}`, options),
    // ADMIN ou PROFESSOR.
    createTag: nome => postJson('/tags', { nome: nome.trim() }),

    // O backend aceita um filtro por vez: conteudoId, autorId ou tagId.
    posts: (options, filters = {}) => request(`/postagens${query(filters)}`, options),
    post: (id, options) => request(`/postagens/${encodeURIComponent(id)}`, options),
    // Multipart: o navegador define o Content-Type com o boundary.
    publish: form => post('/postagens', form),
    // Variante JSON: anexos como links já hospedados ({ nome, url, tipo, tamanho }).
    createPost: data => postJson('/postagens', {
      titulo: data.titulo.trim(), descricao: text(data.descricao), conteudoId: data.conteudoId,
      tagsIds: data.tagsIds, anexos: data.anexos || [],
    }),
    // Autor ou ADMIN. Só título e descrição podem mudar.
    updatePost: (id, data) => send('PATCH', `/postagens/${encodeURIComponent(id)}`,
      JSON.stringify({ titulo: data.titulo.trim(), descricao: text(data.descricao) }), 'application/json'),
    deletePost: id => send('DELETE', `/postagens/${encodeURIComponent(id)}`),
  };
}

export const api = createApi();
