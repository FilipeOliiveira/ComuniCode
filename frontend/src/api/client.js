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
  const json = (method, path, data) => send(method, path, data === undefined ? undefined : JSON.stringify(data), data === undefined ? undefined : 'application/json');
  const id = value => encodeURIComponent(value);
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
    // Autor ou ADMIN. Tira do acervo sem apagar (único caminho para material denunciado).
    archivePost: postId => json('PATCH', `/postagens/${id(postId)}/arquivar`),

    // Comentários.
    comments: (postId, options) => request(`/postagens/${id(postId)}/comentarios`, options),
    createComment: (postId, texto) => json('POST', `/postagens/${id(postId)}/comentarios`, { texto: texto.trim() }),
    updateComment: (commentId, texto) => json('PATCH', `/comentarios/${id(commentId)}`, { texto: texto.trim() }),
    deleteComment: commentId => send('DELETE', `/comentarios/${id(commentId)}`),
    archiveComment: commentId => json('PATCH', `/comentarios/${id(commentId)}/arquivar`),
    // Apenas ADMIN: ATIVO ou OCULTO.
    setCommentStatus: (commentId, status) => json('PATCH', `/comentarios/${id(commentId)}/status`, { status }),

    // Avaliações (nota de 1 a 5, um voto por usuário) e selo de verificado (PROFESSOR ou ADMIN).
    rating: (postId, options) => request(`/postagens/${id(postId)}/avaliacao`, options),
    rate: (postId, nota) => json('PUT', `/postagens/${id(postId)}/avaliacao`, { nota: Number(nota) }),
    removeRating: postId => send('DELETE', `/postagens/${id(postId)}/avaliacao`),
    setVerified: (postId, verificada) => json('PATCH', `/postagens/${id(postId)}/verificada`, { verificada: Boolean(verificada) }),

    // Denúncias. motivo: SPAM, OFENSIVO, PLAGIO ou OUTRO (OUTRO exige descrição).
    reportPost: (postId, data) => json('POST', `/postagens/${id(postId)}/denuncias`, { motivo: data.motivo, descricao: text(data.descricao) }),
    reportComment: (commentId, data) => json('POST', `/comentarios/${id(commentId)}/denuncias`, { motivo: data.motivo, descricao: text(data.descricao) }),
    // Apenas ADMIN.
    reports: (status, options) => request(`/denuncias${query({ status })}`, options),
    resolveReport: (reportId, data) => json('PATCH', `/denuncias/${id(reportId)}`, { status: data.status, arquivarItem: Boolean(data.arquivarItem) }),

    // Notificações do usuário logado.
    notifications: (options, onlyUnread = false) => request(`/notificacoes${onlyUnread ? '?naoLidas=true' : ''}`, options),
    notificationCount: options => request('/notificacoes/contagem', options),
    markNotificationRead: notificationId => json('PATCH', `/notificacoes/${id(notificationId)}/lida`),
    markAllNotificationsRead: () => json('PATCH', '/notificacoes/lidas'),
  };
}

export const api = createApi();
