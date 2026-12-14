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
| `GET /api/postagens/{id}`, `GET /api/conteudos/{id}`, `GET /api/disciplinas/{id}`, `GET /api/disciplinas?nome=`, `GET /api/tags/busca?nome=`, `POST /api/postagens` (JSON com anexos por URL) | `post`, `content`, `discipline`, `disciplines(options, nome)`, `tagByName`, `createPost` | Só no serviço: nenhuma tela atual precisa deles |

Formatos assumidos (conferidos nos DTOs Java):
- `PATCH /api/postagens/{id}` recebe `{ titulo, descricao }` (record `EdicaoRequest`); só esses campos mudam.
- `GET /api/postagens` aceita **um** filtro por vez (`conteudoId`, `autorId` ou `tagId`); com mais de um o backend responde 400.
  "Meus materiais" continua filtrando no navegador por `autorId`, como já fazia.
- `POST /api/auth/cadastro/professor`: `pesoAvaliacao` é fixado em 1 pelo backend; `titulacao` é opcional.
- Campos opcionais vazios são enviados como `null`; números de formulário são convertidos para inteiro.
