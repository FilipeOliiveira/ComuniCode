# Integração backend → frontend

Todas as chamadas novas ficam em `frontend/src/api/client.js` e seguem o padrão existente:
cookie de sessão (`credentials: 'include'`), token CSRF buscado em `/api/auth/csrf` antes de cada
escrita, erros convertidos em `ApiError` com a `mensagem` do `ApiExceptionHandler`, e 401 levando de volta ao login.

| Endpoint | Função no `client.js` | Onde aparece na interface |
|---|---|---|
| `PATCH /api/postagens/{id}` | `updatePost(id, { titulo, descricao })` | Botão **Editar** no card (autor ou ADMIN) → `EditMaterialModal` |
| `DELETE /api/postagens/{id}` | `deletePost(id)` | Botão **Excluir** no card, com confirmação no próprio card |
| `GET /api/postagens?tagId=` | `posts(options, { tagId })` | Novo filtro **Tag** no acervo (`CatalogPage`) |
| `POST /api/tags` | `createTag(nome)` | Botão **Cadastros** → aba Tag (PROFESSOR/ADMIN) |
| `POST /api/conteudos` | `createContent({ titulo, descricao, ordem, disciplinaId })` | **Cadastros** → aba Conteúdo (PROFESSOR/ADMIN) |
| `POST /api/disciplinas` | `createDiscipline({ nome, codigo, descricao, cargaHoraria, periodo })` | **Cadastros** → aba Disciplina (ADMIN) |
| `POST /api/auth/cadastro/professor` | `registerProfessor({ nome, email, senha, registro, titulacao })` | **Cadastros** → aba Professor (ADMIN) |
| `GET /api/postagens?ordenar=relevancia` | `posts(options, filtros)` + `sortCatalog` | Seletor **Ordenar por** no acervo |
| `GET /api/postagens/{id}` | `post(id)` | Abrir **Avaliar e comentar** (`MaterialDetailModal`); registra a visualização |
| `PATCH /api/postagens/{id}/arquivar` | `archivePost(id)` | Botões **Arquivar** e **Arquivar e publicar nova versão** no card |
| `GET`/`POST /api/postagens/{id}/comentarios`, `PATCH`/`DELETE /api/comentarios/{id}`, `PATCH .../arquivar` | `comments`, `createComment`, `updateComment`, `deleteComment`, `archiveComment` | Comentários no `MaterialDetailModal` |
| `PATCH /api/comentarios/{id}/status` | `setCommentStatus(id, status)` | **Ocultar** / **Reexibir** comentário (ADMIN) |
| `GET`/`PUT`/`DELETE /api/postagens/{id}/avaliacao` | `rating`, `rate`, `removeRating` | Estrelas no `MaterialDetailModal` |
| `PATCH /api/postagens/{id}/verificada` | `setVerified(id, valor)` | **Marcar como verificado** (PROFESSOR/ADMIN) |
| `POST /api/postagens/{id}/denuncias`, `POST /api/comentarios/{id}/denuncias` | `reportPost`, `reportComment` | **Denunciar material** / **Denunciar comentário** |
| `GET /api/denuncias`, `PATCH /api/denuncias/{id}` | `reports(status)`, `resolveReport(id, dados)` | Botão **Moderação** (`ModerationModal`, ADMIN) |
| `GET /api/notificacoes`, `/contagem`, `PATCH .../lida`, `/lidas` | `notifications`, `notificationCount`, `markNotificationRead`, `markAllNotificationsRead` | Sino no cabeçalho (`NotificationBell`) |
| `GET /api/conteudos/{id}`, `GET /api/disciplinas/{id}`, `GET /api/disciplinas?nome=`, `GET /api/tags/busca?nome=`, `POST /api/postagens` (JSON com anexos por URL) | `content`, `discipline`, `disciplines(options, nome)`, `tagByName`, `createPost` | Só no serviço: nenhuma tela atual precisa deles |

Formatos assumidos (conferidos nos DTOs Java):
- `PATCH /api/postagens/{id}` recebe `{ titulo, descricao }` (record `EdicaoRequest`); só esses campos mudam.
- `GET /api/postagens` aceita **um** filtro por vez (`conteudoId`, `autorId` ou `tagId`); com mais de um o backend responde 400.
  "Meus materiais" continua filtrando no navegador por `autorId`, como já fazia.
- `POST /api/auth/cadastro/professor`: `pesoAvaliacao` é fixado em 3 pelo backend (aluno vale 1 e administrador 5); `titulacao` é opcional.
- Campos opcionais vazios são enviados como `null`; números de formulário são convertidos para inteiro.
