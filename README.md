# ComuniCode

Portal acadêmico colaborativo em que alunos e professores de Ciência da Computação (UFMA)
publicam, encontram, avaliam e comentam materiais de estudo: slides, PDFs, documentos,
imagens e vídeos, organizados por disciplina.

```
Navegador ──► Frontend (Vite, porta 5173) ──proxy /api──► Backend (Spring Boot, porta 8081) ──► PostgreSQL + Storage (Supabase)
              React 19 + Tailwind CSS                      Spring Security + JPA
```

| Pasta | Conteúdo |
|-------|----------|
| `demo/` | Backend: API REST em Java 25 e Spring Boot 4 |
| `demo/database/` | Script do banco (`criar_banco_portal.sql`) e migrações (`migracoes/`) |
| `frontend/` | Interface em React, Vite e Tailwind |
| `docs/` | Documentação detalhada do projeto |

---

## 1. Requisitos

- **JDK 25.** O Maven não precisa ser instalado: o projeto traz o wrapper `mvnw`.
- **Node.js 20 ou mais recente**, com npm.
- **O arquivo `.env`**, que o grupo envia junto com os links da entrega. Ele traz as
  credenciais do banco e do Storage do Supabase, que por segurança não ficam no repositório.

## 2. Configurar o backend

Coloque o arquivo `.env` enviado pelo grupo dentro da pasta `demo/`, ficando em
`demo/.env`. Não é preciso editar nada: o backend lê esse arquivo sozinho ao iniciar.

Para usar um Supabase próprio, copie `demo/.env.example` para `demo/.env` e preencha os
valores (veja também a seção 5). Use linhas `CHAVE=valor`, sem aspas:

```properties
DB_URL=jdbc:postgresql://HOST:5432/postgres?sslmode=require
DB_USERNAME=usuario_do_banco
DB_PASSWORD=senha_do_banco
SUPABASE_URL=https://SEU_PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=chave_secreta
SUPABASE_STORAGE_BUCKET=materiais
SESSION_COOKIE_SECURE=false
```

`SUPABASE_URL` e a chave secreta só são usados no envio e no download de arquivos. A chave
secreta fica só no backend; nunca coloque esses valores no frontend.

## 3. Executar

Abra **dois terminais** na raiz do repositório.

**Terminal 1: backend**

```powershell
cd demo
.\mvnw.cmd spring-boot:run        # Linux/macOS: ./mvnw spring-boot:run
```

O backend está pronto quando aparece `Started DemoApplication`. A API fica em
`http://localhost:8081`.

**Terminal 2: frontend**

```powershell
cd frontend
npm ci
npm run dev
```

Abra **http://localhost:5173** no navegador.

> Use sempre o mesmo endereço (`localhost` **ou** `127.0.0.1`): o cookie de sessão pertence
> ao host. Reiniciar o backend encerra as sessões abertas, e é preciso entrar de novo.

## 4. Como usar

1. Crie uma conta de **aluno** na tela de cadastro e entre com ela.
2. Navegue pelo **acervo**: busque por texto e filtre por professor, disciplina, formato e tag;
   ordene por relevância; use "Meus materiais" para ver o que você publicou.
3. **Publique** um material com 1 a 5 arquivos de até 25 MB cada.
4. Abra um material para **baixar anexos, comentar, avaliar (1 a 5) ou denunciar**.
5. Acompanhe as **notificações** no sino do cabeçalho.

Professores veem também a tela **Cadastros** (conteúdos e tags). Administradores veem
**Cadastros** completa (também professores e disciplinas) e **Moderação** (fila de denúncias).

### Perfis

| Perfil | Como é criado | O que pode fazer |
|--------|---------------|------------------|
| Aluno | Cadastro público na tela inicial | Publicar, comentar, avaliar, denunciar, gerenciar os próprios materiais |
| Professor | Pelo administrador, na tela **Cadastros** | O mesmo que o aluno; também cria conteúdos e tags. O voto dele pesa mais na avaliação |
| Administrador | Direto no banco (veja abaixo) | Tudo; cadastra professores e disciplinas, modera denúncias, vê rascunhos de todos |

**Criar o primeiro administrador.** No SQL Editor do Supabase, troque nome, e-mail e senha e execute:

```sql
WITH novo AS (
  INSERT INTO public.usuario (nome, email, senha_hash)
  VALUES ('Admin', 'admin@exemplo.com', crypt('troque-esta-senha', gen_salt('bf')))
  RETURNING id
)
INSERT INTO public.administrador (id, nivel_acesso) SELECT id, 'TOTAL' FROM novo;
```

A senha é gravada com BCrypt, o mesmo formato que o backend usa.

## 5. Como o sistema funciona

- **Autenticação.** O login usa sessão HTTP com cookie HttpOnly e token CSRF, e as senhas são
  guardadas com hash BCrypt. A sessão expira após 30 minutos sem uso. O frontend não guarda
  senha nem token no navegador.
- **Integração.** O navegador só fala com o Vite. O Vite encaminha `/api` para o backend, por
  isso não é preciso configurar CORS.
- **Materiais.** Uma postagem pertence a uma disciplina e a um conteúdo, tem tags e de 1 a 5
  anexos. Os arquivos ficam num bucket **privado** do Supabase Storage, e o download usa um
  link temporário de 60 segundos. Um rascunho é visível apenas para o autor e para os administradores.
- **Avaliação e ranking.** As notas vão de 1 a 5, com peso por perfil (o voto do professor pesa
  mais). O ranking por relevância usa uma média bayesiana, para que poucos votos não dominem a ordem.
- **Moderação.** Qualquer usuário pode denunciar materiais e comentários, e o administrador
  analisa a fila. Um item é suspenso automaticamente quando mais de 70% de quem o viu o denunciou,
  com pelo menos 10 visualizações. Um item denunciado só pode ser arquivado, não excluído.
- **Notificações.** O autor é avisado de comentários, avaliações, denúncias, suspensões e
  reativações.
- **Banco.** É um PostgreSQL com 16 tabelas e RLS ativo, acessado somente pelo backend. O Hibernate
  apenas **valida** o schema (`ddl-auto=validate`): se o banco não tiver as tabelas, o backend
  não inicia.

**Usar um Supabase próprio, em vez do banco do grupo:**

1. No SQL Editor, execute `demo/database/criar_banco_portal.sql` e depois
   `demo/database/migracoes/001_interacao.sql`, **uma vez cada, nessa ordem**.
2. Em Storage, crie um bucket **privado** chamado `materiais`.
3. Preencha o `demo/.env` com os dados de *Connect > JDBC* (Session pooler, porta 5432) e de
   *Project Settings > API*.

## 6. Testes

```powershell
cd demo;     .\mvnw.cmd test       # backend: unitários e integração com H2
cd frontend; npm test              # frontend: testes unitários
cd frontend; npm run test:e2e      # frontend: Playwright, contra uma API simulada
```

Os testes de backend que usam o banco real (`*SupabaseIT`) estão descritos em
`demo/TESTES_INTEGRACAO.md`.

## 7. Problemas comuns

| Sintoma | Causa e solução |
|---------|-----------------|
| Backend não inicia, com erro de schema ou de tabela ausente | O script ou a migração 001 não foi aplicado no banco (seção 5) |
| Backend não conecta ao banco | Confira se o arquivo está em `demo/.env` com esse nome exato (o Windows às vezes salva como `.env.txt` ou `env`) e se o backend foi iniciado de dentro da pasta `demo` |
| A tela mostra falha de conexão com a API | O backend não está rodando na porta 8081 |
| O sistema volta para o login sozinho | O backend foi reiniciado, ou o site foi aberto por `localhost` e por `127.0.0.1` ao mesmo tempo |
| O envio de arquivo falha | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` ou o bucket não estão configurados |

## Documentação detalhada

- [docs/PROJETO.md](docs/PROJETO.md): arquitetura, modelo de dados e decisões
- [Diagrama de classes (PDF)](<docs/User Management Framework-2026-09-12-194317.pdf>): modelo do domínio
- [demo/README_API.md](demo/README_API.md): todas as rotas da API
- [demo/README_SUPABASE.md](demo/README_SUPABASE.md): configuração do banco
- [docs/UPLOAD_ARQUIVOS.md](docs/UPLOAD_ARQUIVOS.md): envio de arquivos
- [docs/STATUS_E_PROXIMOS_PASSOS.md](docs/STATUS_E_PROXIMOS_PASSOS.md): o que está pronto e o que falta
