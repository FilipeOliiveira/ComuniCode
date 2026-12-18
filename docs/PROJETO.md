# ComuniCode

> Portal acadêmico colaborativo para alunos e professores de Ciência da Computação (UFMA) compartilharem materiais de estudo.

Este documento descreve o estado da branch `main`, que já inclui a interação (comentários, avaliações, denúncias e notificações), com a migração 001 aplicada no Supabase.

---

## 1. O que é o projeto

O **ComuniCode** é um repositório de materiais acadêmicos. Alunos e professores publicam, encontram e avaliam conteúdos ligados às disciplinas do curso, como slides, PDFs, documentos, imagens e vídeos.

| Funcionalidade | Situação |
|----------------|----------|
| Cadastro de aluno, login, logout e sessão | ✅ Implementado (backend + frontend) |
| Cadastro de professor (feito por admin) | ✅ Backend + frontend (tela **Cadastros**) |
| Disciplinas, conteúdos e tags | ✅ Backend + frontend (listagem e cadastro pela tela **Cadastros**) |
| Postagens com anexos e tags (criar, editar, excluir) | ✅ Backend + frontend (editar e excluir pelo card) |
| Acervo com busca e filtros combinados (inclusive por tag) | ✅ Frontend integrado à API |
| Upload real de arquivos / publicação pela interface | ✅ Backend + frontend (Supabase Storage). Veja [UPLOAD_ARQUIVOS.md](UPLOAD_ARQUIVOS.md) |
| Comentários, avaliações e ranking | ✅ Backend + frontend. Nota de 1 a 5 com peso por perfil, média bayesiana, selo "verificado" e ordenação por relevância |
| Denúncias, moderação e suspensão automática | ✅ Backend + frontend. Fila do admin; item denunciado só é arquivado; suspensão quando mais de 70% de quem viu denunciou |
| Notificações | ✅ Backend + frontend. Sino no cabeçalho |
| Migração `001_interacao.sql` | ✅ Validada num Postgres local e **aplicada no Supabase**. Num banco novo, precisa ser aplicada antes de subir o backend |

Detalhes da interação em [RELATORIO_INTERACAO.md](RELATORIO_INTERACAO.md). O que falta para o sistema ficar completo está em [STATUS_E_PROXIMOS_PASSOS.md](STATUS_E_PROXIMOS_PASSOS.md).

## 2. Arquitetura

```
ComuniCode/
├── demo/                         # Backend: Spring Boot + PostgreSQL (Supabase)
│   ├── database/criar_banco_portal.sql
│   ├── database/migracoes/       # SQL incremental, revisado pelo grupo antes de aplicar
│   ├── src/main/java/com/example/demo/
│   │   ├── config/               # SecurityConfig, TesteBancoConfig
│   │   ├── controller/           # Endpoints REST + tratamento de erros
│   │   ├── dto/                  # Objetos de entrada/saída da API
│   │   ├── exception/            # Exceções de negócio
│   │   ├── model/                # Entidades JPA e enums
│   │   ├── repository/           # Spring Data JPA
│   │   ├── security/             # Usuário autenticado e UserDetailsService
│   │   └── services/             # Regras de negócio e permissões
│   ├── src/test/java/...         # Testes unitários, H2 e integração com Supabase
│   ├── README_API.md             # Referência da API
│   ├── README_SUPABASE.md        # Configuração do banco
│   └── TESTES_INTEGRACAO.md      # Testes contra o Supabase
├── frontend/                     # Interface: React + Vite + Tailwind CSS
│   ├── src/api/client.js         # Cliente HTTP (sessão + CSRF)
│   ├── src/components/           # AuthPage, CatalogPage, MaterialCard, MaterialDetailModal, ModerationModal, NotificationBell...
│   ├── tests/                    # node:test e Playwright (tests/browser)
│   └── vite.config.js            # Proxy /api → backend
├── .vscode/launch.json           # Configurações de execução do backend
└── docs/                         # Esta documentação, UPLOAD_ARQUIVOS, INTEGRACAO_FRONTEND, PLANO/RELATORIO_INTERACAO, STATUS_E_PROXIMOS_PASSOS e o diagrama de classes (PDF)
```

```
Navegador ──► Vite (5173) ──proxy /api──► Spring Boot (8081) ──JDBC──► PostgreSQL (Supabase)
             React + Tailwind            Security + JPA                 16 tabelas (com a migração 001), RLS ativo
```

### 2.1 Backend (`demo/`)

| Item | Tecnologia |
|------|------------|
| Linguagem | Java 25 |
| Framework | Spring Boot 4.1.1 (Web MVC, Data JPA, Security, Actuator) |
| Banco | PostgreSQL no Supabase (`ddl-auto=validate`: o Hibernate não altera o schema) |
| Autenticação | Spring Security com login por formulário, sessão HTTP e CSRF |
| Senhas | Hash BCrypt |
| Testes | JUnit + Mockito + H2. Classes `*SupabaseIT` usam o banco real |
| Porta | `8081` |

**Camadas**

- **model**: `Usuario` (abstrata, herança `JOINED`) → `Aluno`, `Professor`, `Administrador`; além de `Disciplina`, `Conteudo`, `Postagem`, `Anexo`, `Tag`, `Comentario`, `Avaliacao`, `Denuncia`, `Visualizacao` e `Notificacao`. Enums:
  - `StatusPostagem` (RASCUNHO, PUBLICADA, ARQUIVADA, SUSPENSA)
  - `StatusComentario` (ATIVO, OCULTO, DELETADO, ARQUIVADO, SUSPENSO)
  - `TipoNotificacao` (NOVO_COMENTARIO, NOVA_AVALIACAO, DENUNCIA_RECEBIDA, DENUNCIA_RESOLVIDA, ITEM_SUSPENSO, ITEM_REATIVADO, ITEM_ARQUIVADO)
  - `StatusDenuncia` (PENDENTE, ANALISADA, REJEITADA)
  - `MotivoDenuncia` (SPAM, OFENSIVO, PLAGIO, OUTRO)
  - `TipoAnexo` (PDF, IMAGEM, VIDEO, DOCUMENTO)
- **services**: `UsuarioService`, `DisciplinaService`, `ConteudoService`, `TagService`, `PostagemService`, `PostagemApiService`, `PublicacaoService` (upload + publicação), `AnexoService` (download), `ValidadorArquivos`, `ComentarioService`, `AvaliacaoService` (pesos e score), `DenunciaService`, `ModeracaoService` (visualizações e suspensão automática) e `NotificacaoService`. Aplicam as regras de negócio e de permissão (por exemplo, só o autor ou um admin edita uma postagem).
- **storage**: `ArmazenamentoArquivos` e `SupabaseStorage`, cliente da API REST do Supabase Storage (bucket privado).
- **controller**: `AuthController`, `DisciplinaController`, `ConteudoController`, `TagController`, `PostagemController`, `AnexoController`, `ComentarioController`, `AvaliacaoController`, `DenunciaController` e `NotificacaoController`. O `ApiExceptionHandler` padroniza os erros como `{ "status", "mensagem" }`.
- **dto**: as entradas rejeitam campos desconhecidos, o que impede, por exemplo, enviar `perfil` ou `senhaHash`. As respostas nunca expõem senha nem e-mail do autor.

**Principais rotas** (referência completa em [`demo/README_API.md`](../demo/README_API.md))

| Rota | Acesso |
|------|--------|
| `GET /api/auth/csrf`, `POST /api/auth/login`, `POST /api/auth/cadastro/aluno` | Público |
| `GET /api/auth/me`, `POST /api/auth/logout` | Sessão |
| `POST /api/auth/cadastro/professor`, `POST /api/disciplinas` | Admin |
| `POST /api/conteudos`, `POST /api/tags` | Professor ou admin |
| `GET /api/disciplinas`, `/api/conteudos`, `/api/tags`, `/api/postagens` | Autenticado |
| `POST /api/postagens` (JSON) | Autenticado (a postagem começa como RASCUNHO) |
| `POST /api/postagens` (multipart) | Autenticado (upload de 1 a 5 arquivos; publica direto) |
| `GET /api/anexos/{id}/arquivo` | Autenticado (redireciona para link temporário de 60 s) |
| `PATCH` / `DELETE /api/postagens/{id}` | Autor ou admin (excluir dá 409 se houver denúncia) |
| `PATCH /api/postagens/{id}/arquivar` | Autor ou admin |
| `GET`/`POST /api/postagens/{id}/comentarios`, `PATCH`/`DELETE /api/comentarios/{id}` | Autenticado (editar só o autor) |
| `GET`/`PUT`/`DELETE /api/postagens/{id}/avaliacao` | Autenticado (não avalia o próprio material) |
| `PATCH /api/postagens/{id}/verificada` | Professor ou admin |
| `POST /api/postagens/{id}/denuncias`, `POST /api/comentarios/{id}/denuncias` | Autenticado (não denuncia o próprio item) |
| `GET /api/denuncias`, `PATCH /api/denuncias/{id}`, `PATCH /api/comentarios/{id}/status` | Admin |
| `GET /api/notificacoes`, `/contagem`, `PATCH .../lida`, `/lidas` | Autenticado (só as próprias) |
| `GET /actuator/health` | Público |

A sessão fica em memória e expira após 30 minutos sem uso. O cookie é HttpOnly com SameSite=Lax. Não existe rota pública para criar administrador: o primeiro admin precisa ser cadastrado direto no banco.

### 2.2 Banco de dados

O script `demo/database/criar_banco_portal.sql` cria **14 tabelas** no schema `public`, e a migração `demo/database/migracoes/001_interacao.sql` acrescenta `visualizacao` e `notificacao` (16 no total):

| Grupo | Tabelas |
|-------|---------|
| Usuários (herança JOINED) | `usuario`, `aluno`, `professor`, `administrador` |
| Estrutura acadêmica | `disciplina`, `conteudo`, `professor_disciplina` |
| Publicações | `postagem`, `anexo`, `tag`, `postagem_tag` |
| Interação e moderação | `comentario`, `avaliacao`, `denuncia`, `visualizacao`, `notificacao` (migração 001) |

- Chaves primárias são `UUID`, e as subclasses de usuário compartilham a PK com `usuario`.
- O **RLS está habilitado** e o acesso das roles `anon`/`authenticated` foi revogado. Todo acesso passa pelo backend.
- A autenticação é feita pelo Spring Security, não pelo Supabase Auth.

### 2.3 Frontend (`frontend/`)

| Item | Tecnologia |
|------|------------|
| UI | React 19 |
| Build/dev server | Vite 6, com proxy de `/api` para `http://127.0.0.1:8081` |
| Estilo | Tailwind CSS 3, tema escuro |
| Testes | `node --test` (unitários) e Playwright (ponta a ponta, com API simulada) |

Fluxo da interface:

1. **`App.jsx`** consulta `/api/auth/me` para restaurar a sessão. Se a resposta for 401, mostra a tela de login. A sessão é verificada de novo sempre que a aba volta ao foco.
2. **`AuthPage`** cuida do login e do cadastro de aluno, buscando um token CSRF antes de cada envio.
3. **`CatalogPage`** carrega disciplinas e postagens da API e oferece busca e filtros por professor, disciplina, formato e tag, além de "Meus materiais", logout e "Atualizar acervo". Também tem estados próprios para carregamento, erro e lista vazia. O autor (ou um admin) edita o material pelo `EditMaterialModal` e o exclui pelo próprio card, com confirmação.
4. **`MaterialDetailModal`** (botão "Avaliar e comentar" do card) mostra estrelas, selo de verificado, denúncia e comentários; **`ModerationModal`** (botão **Moderação**, só admin) é a fila de denúncias; **`NotificationBell`** fica no cabeçalho. O acervo ordena por data ou relevância e esconde materiais arquivados e suspensos (que continuam em "Meus materiais").
5. **`ManageCatalogModal`** (botão **Cadastros**) cadastra tags e conteúdos (professor/admin) e disciplinas e professores (admin).
6. **`api/client.js`** centraliza as chamadas com `credentials: 'include'` e o cabeçalho CSRF.

Senhas e tokens não são gravados no `localStorage`; a sessão depende apenas do cookie emitido pelo backend. O botão "Enviar material" abre o `PublishMaterialModal`, que envia os arquivos ao backend e publica o material (detalhes em [UPLOAD_ARQUIVOS.md](UPLOAD_ARQUIVOS.md)). O mapa de cada endpoint para a função do `client.js` e a tela correspondente está em [INTEGRACAO_FRONTEND.md](INTEGRACAO_FRONTEND.md).

## 3. Como executar

São necessários **dois terminais**.

**Backend** (JDK 25, com o schema já criado no Supabase):

```powershell
cd demo
copy .env.example .env    # preencha DB_URL, DB_USERNAME, DB_PASSWORD e, para upload, SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY
.\mvnw.cmd spring-boot:run
```

**Frontend** (Node.js):

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev           # abre em http://localhost:5173
```

Use sempre o mesmo host (`localhost` **ou** `127.0.0.1`) para que o cookie de sessão funcione.

**Testes**

```powershell
cd demo;     .\mvnw.cmd test        # 107 testes, unitários + H2 (não acessa o Supabase)
cd frontend; npm.cmd test           # unitários
cd frontend; npm.cmd run test:e2e   # Playwright
```

Os testes `ServicesSupabaseIT` (com rollback) e `CadastroPermanenteSupabaseIT` (grava dados de verdade) rodam só quando chamados explicitamente. Veja [`demo/TESTES_INTEGRACAO.md`](../demo/TESTES_INTEGRACAO.md).

## 4. Histórico do repositório

Repositório remoto: `github.com/FilipeOliiveira/ComuniCode`

| Data | Autor | Commit |
|------|-------|--------|
| 2026-09-17 | João | Configura projeto Spring Boot com Supabase |
| 2026-09-17 | João Victor | Add database connection string and agent skills info |
| 2026-09-20 | Hyago | Criação das classes do projeto |
| 2026-09-29 | Hyago | Adiciona serviços e repositórios de usuário, disciplina e postagem |
| 2026-09-30 | João | Atualiza services e testes de integração |
| 2026-09-30 | João | Implementa conteúdos, tags, consultas e edição de postagens |
| 2026-10-01 | João | Implementa autenticação por sessão e API com permissões |
| 2026-10-28 | Ana Luiza | Implementa primeira versão da interface *(branch `feature/interface-comunicode`)* |
| 2026-10-29 | João | Integra frontend com autenticação e acervo da API |
| 2026-10-29 | João | Atualiza branch com a versão local |
| 2026-11-16 | Filipe | Remove logs gerados e adiciona `.gitignore` na raiz |
| 2026-11-16 | Filipe | Adiciona documentação geral do projeto (`docs/PROJETO.md`) |
| 2026-11-16 | Filipe | Upload real de arquivos (Supabase Storage) e publicação pela interface *(branch `feature/upload-arquivos`)* |
| 2026-11-16 | Filipe | Merge do PR #1 (`feature/upload-arquivos`) na `main` |
| 2026-12-14 | Hyago | Integra na interface a edição/exclusão de materiais, o filtro por tag e a tela de cadastros |
| 2026-12-17 | Filipe | Remove o submódulo `ComuniCode` e um arquivo adicionados por engano, atualiza a documentação, adiciona o plano de interação com as decisões do grupo (incluindo a suspensão por denúncias) e o rascunho da migração 001 |
| 2026-12-18 | Filipe | Implementa comentários, avaliações e ranking, denúncias com moderação e suspensão automática, e notificações (backend + frontend + testes); adiciona relatório e status do projeto |
| 2026-12-18 | João | Registra a migração 001 aplicada no Supabase e corrige o erro ao abrir material com requisições simultâneas |
| 2026-12-18 | João | Aviso de denúncia no card próprio para o admin, com atalho para a moderação |
| 2026-12-18 | João | Carrega os dados dos materiais em lote (o acervo cai de 77 para 10 consultas) |
| 2026-12-18 | João | Rascunho privado, visível só para o autor e o admin |
| 2026-12-18 | João | Adiciona o README principal com instruções de execução e explica a entrega do `.env` fora do repositório |
| 2026-12-18 | João | Remove o protótipo de upload local, os PDFs de exemplo, as anotações de conexão do banco e o roteiro de apresentação |
| 2026-12-18 | Ana Luiza | Corrige a contagem de testes e o histórico da documentação |

A `main` foi atualizada por fast-forward até a `minha-nova-versao`, que já inclui e expande a interface criada em `feature/interface-comunicode`. O upload de arquivos foi desenvolvido na branch `feature/upload-arquivos` e integrado à `main` pelo PR #1. A interação foi commitada direto na `main`; a branch `feature/interacao` ficou parada antes desse código e pode ser apagada.

## 5. Próximos passos

Lista completa, com prioridades e sugestão de divisão, em [STATUS_E_PROXIMOS_PASSOS.md](STATUS_E_PROXIMOS_PASSOS.md).

- Gestão de usuários pelo admin, perfil com troca de senha e recuperação de senha.
- Edição e exclusão de disciplinas, conteúdos e tags; edição de tags e anexos de um material.
- Upload direto do navegador para arquivos maiores.
- Botões "Salvar como rascunho" e "Publicar" (o rascunho já é privado) e paginação das listagens.
- Migrações versionadas do banco, CI e deploy com HTTPS (`SESSION_COOKIE_SECURE=true`).
- Uma role dedicada no banco para o backend em produção, em vez de `postgres`.

## 6. Equipe

Contribuidores no histórico de commits: João Victor de Oliveira Carneiro, Ana Luiza Oliveira Montelo, Hyago e Filipe Oliveira.
