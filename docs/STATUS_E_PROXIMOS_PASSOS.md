# ComuniCode: o que está pronto e o que falta

> Situação da `main`, que já inclui a interação (comentários, avaliações, denúncias e notificações), com a migração 001 aplicada no Supabase. Documento para a equipe dividir o trabalho que resta.

## 1. Onde estamos

O portal já cobre o ciclo principal: **entrar → encontrar material → abrir/baixar → avaliar e comentar → publicar**, com moderação e notificações. O que falta é sobretudo administração de cadastros, ajustes de produto e a parte de infraestrutura para colocar o sistema no ar.

## 2. Pronto

| Área | Funcionalidade | Onde |
|------|----------------|------|
| Contas | Cadastro de aluno, login, logout, sessão com CSRF e expiração em 30 min | `AuthController`, `AuthPage` |
| Contas | Cadastro de professor pelo admin (peso de voto 3) | Tela **Cadastros** |
| Estrutura | Disciplinas (admin), conteúdos e tags (professor/admin): criar e listar | Tela **Cadastros** |
| Materiais | Publicar com upload real (1 a 5 arquivos, até 25 MB, Supabase Storage privado) | `PublishMaterialModal` |
| Materiais | Editar título e descrição, excluir, arquivar | Card do material |
| Materiais | Download por link temporário de 60 s | `GET /api/anexos/{id}/arquivo` |
| Acervo | Busca sem acento e filtros por professor, disciplina, formato e tag; "Meus materiais" | `CatalogPage` |
| Interação | Comentários (editar, excluir, arquivar, moderar) | `MaterialDetailModal` |
| Interação | Avaliação de 1 a 5 com peso por perfil, média ponderada, selo "verificado" | `MaterialDetailModal` |
| Ranking | Score bayesiano e ordenação "Relevância" | Seletor "Ordenar por" |
| Moderação | Denúncias, fila do admin, bloqueio de exclusão de item denunciado, suspensão automática (> 70% de quem viu, mínimo 10) | Botão **Moderação** |
| Notificações | Comentário, avaliação, denúncia, suspensão e reativação, com sino e contador | Cabeçalho |
| Segurança | RLS ativo, banco só via backend, DTOs que rejeitam campos extras, nenhuma senha ou e-mail nas respostas, sem rota pública de admin | `SecurityConfig` |
| Materiais | Rascunho privado: só o autor e o admin o veem | `PostagemService.visivelPara` |
| Qualidade | 122 testes de backend, 29 unitários e 14 Playwright no frontend | `mvnw test`, `npm test` |

## 3. Integração da interação (concluída)

1. ✅ Projeto do Supabase restaurado.
2. ✅ Migração `demo/database/migracoes/001_interacao.sql` aplicada no Supabase (tabelas `notificacao` e `visualizacao` conferidas). Não execute de novo: uma segunda execução falha de propósito.
3. ✅ Código da interação integrado à `main`.

## 4. O que falta para o sistema ficar completo

Prioridade: 🔴 alta (necessário para uso real), 🟡 média (melhora muito o produto), 🟢 baixa (desejável).

### Produto

| # | Item | Prioridade | Observação |
|---|------|------------|------------|
| 1 | **Rascunhos como funcionalidade**: o rascunho já é privado (só autor e admin), mas a interface não oferece "Salvar como rascunho" nem botão "Publicar" | 🟢 | Rota `PATCH /api/postagens/{id}/publicar` e os dois botões |
| 2 | **Gestão de usuários pelo admin**: listar, desativar e reativar contas, promover professor | 🔴 | Hoje só se cria professor; desativar exige SQL |
| 3 | **Perfil do usuário**: trocar a própria senha, editar nome e semestre | 🔴 | Não há rota para isso |
| 4 | **Recuperar senha** por e-mail | 🟡 | Exige um serviço de e-mail (SMTP ou Resend) |
| 5 | **Editar e excluir disciplinas, conteúdos e tags** | 🟡 | Hoje só é possível criar |
| 6 | **Editar tags e anexos** de um material já publicado | 🟡 | A edição cobre só título e descrição |
| 7 | **Vínculo professor ↔ disciplina** (tabela `professor_disciplina` já existe, sem uso) | 🟡 | Por exemplo, um filtro "minhas disciplinas" para o professor |
| 8 | **Paginação** das listagens (acervo, comentários, notificações, moderação) | 🟡 | Hoje vem tudo de uma vez; vai pesar com muitos materiais |
| 9 | **Busca no servidor** (texto completo) | 🟢 | Hoje a busca filtra a lista já carregada |
| 10 | **Visualização de PDF e imagem dentro do portal** | 🟢 | Hoje abre em nova aba |
| 11 | **Notificações em tempo real** (WebSocket/SSE) e por e-mail | 🟢 | Hoje o sino consulta a cada 60 s |
| 12 | **Painel de estatísticas** (materiais mais vistos, mais bem avaliados por disciplina) | 🟢 | A tabela `visualizacao` já tem os dados |
| 13 | **Upload direto do navegador para o Storage** (arquivos acima de 25 MB) | 🟢 | Link assinado de upload |

### Infraestrutura e qualidade

| # | Item | Prioridade | Observação |
|---|------|------------|------------|
| 14 | **Deploy** do backend e do frontend com HTTPS | 🔴 | Por exemplo, Render ou Railway (backend) e Vercel ou Netlify (frontend), com `SESSION_COOKIE_SECURE=true` |
| 15 | **Role própria no banco** para o backend, em vez de `postgres` | 🔴 | Princípio do menor privilégio |
| 16 | **Migrações versionadas** (Flyway) no lugar de SQL manual | 🟡 | Evita depender de aplicar SQL à mão, como foi com a 001 |
| 17 | **CI no GitHub Actions** rodando `mvnw test`, `npm test`, e2e e build a cada PR | 🟡 | |
| 18 | **Limite de tentativas de login** (rate limit) | 🟡 | Proteção contra força bruta |
| 19 | **Sessão compartilhada** (Spring Session JDBC/Redis) | 🟢 | Necessário só com mais de uma instância |
| 20 | **Logs e monitoramento** em produção | 🟢 | O Actuator já expõe `/actuator/health` |
| 21 | **Revisão de acessibilidade** (leitor de tela, contraste) | 🟢 | Os testes já usam papéis ARIA, o que ajuda |

## 5. Sugestão de divisão (4 pessoas)

| Pessoa | Bloco | Itens |
|--------|-------|-------|
| 1 | Banco e infraestrutura | 15, 16, 17 |
| 2 | Contas e administração | 2, 3, 4, 18 |
| 3 | Materiais e cadastros | 1, 5, 6, 7 |
| 4 | Experiência e escala | 8, 9, 10, 12 |

O deploy (14) fica para o fim, com o grupo todo, depois do CI.

## 6. Documentos de referência

- [PROJETO.md](PROJETO.md): visão geral, arquitetura e rotas.
- [RELATORIO_INTERACAO.md](RELATORIO_INTERACAO.md): o que foi entregue na interação e como testar.
- [PLANO_INTERACAO.md](PLANO_INTERACAO.md): decisões D1 a D9.
- [UPLOAD_ARQUIVOS.md](UPLOAD_ARQUIVOS.md) e [INTEGRACAO_FRONTEND.md](INTEGRACAO_FRONTEND.md).
- [`demo/README_API.md`](../demo/README_API.md): referência da API.
- [ROTEIRO_APRESENTACAO.md](ROTEIRO_APRESENTACAO.md): roteiro da apresentação.
