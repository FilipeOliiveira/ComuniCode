# Plano de ação: comentários, avaliações, denúncias, ranking e notificações

> Status: **planejado** (nada implementado ainda). Branch sugerida: `feature/interacao`.
> Escrito em 2026-12-17 a partir do schema em `demo/database/criar_banco_portal.sql` e do código da `main`.

## 1. Ponto de partida

| Item | O que já existe | O que falta |
|------|-----------------|-------------|
| Comentários | Tabela `comentario` e enum `StatusComentario` (ATIVO, OCULTO, DELETADO) | Entidade, repositório, service, controller, DTOs e tela |
| Avaliações | Tabela `avaliacao` (`nota`, `peso`) e `professor.peso_avaliacao` | Tudo acima, além das regras de nota e voto |
| Denúncias | Tabela `denuncia` e enums `MotivoDenuncia` / `StatusDenuncia` | Tudo acima, além da fila de moderação |
| Ranking | Colunas `postagem.pontuacao`, `score_relevancia` e `verificada`, mais o índice `idx_postagem_ranking` | Cálculo, ordenação na API e na tela |
| Notificações | **Nenhuma tabela** | Decisão de modelo (ver D4) |

Observação: `denuncia.postagem_id` é `ON DELETE RESTRICT`. Hoje, o `DELETE /api/postagens/{id}` de uma postagem com denúncia vai falhar no banco. O plano trata disso na Fase 3.

## 2. Decisões que o grupo precisa tomar antes de codar

| # | Decisão | Proposta |
|---|---------|----------|
| D1 | Escala da nota | Inteiro de **1 a 5**, validado no service. Depois vem um CHECK por migração |
| D2 | Um voto ou histórico por usuário/postagem? | **Um voto**, com re-avaliação sobrescrevendo (upsert no service). Migração opcional: `UNIQUE (postagem_id, usuario_id)` |
| D3 | Peso do voto | Aluno = 1 e professor = `peso_avaliacao`. Admin conta como 1 |
| D4 | Notificações | **Fase 1 sem tabela nova:** um feed derivado do que aconteceu nas *minhas* postagens (comentários, avaliações e denúncias resolvidas). O "lido até" fica no navegador. **Fase 2 (opcional):** tabela `notificacao` via SQL novo, revisado pelo grupo |
| D5 | Fórmula do ranking | `pontuacao` = média ponderada das notas. `score_relevancia` = média bayesiana (ver §3.4) + bônus se `verificada` |
| D6 | Quem marca `verificada` | Professor da disciplina ou admin |
| D7 | Excluir postagem com denúncia | Retornar **409** com a mensagem "postagem possui denúncias; arquive-a". A tela passa a oferecer "Arquivar" |
| D8 | Autor pode avaliar/denunciar a própria postagem? | **Não** (400) |

Nenhuma dessas decisões exige trocar `ddl-auto`. As migrações D1 e D2 e a tabela da D4 são opcionais, entram por SQL novo e passam por revisão do grupo.

## 3. Plano de ação por fase

Cada fase é um PR separado para a `main`, com o `PROJETO.md` atualizado no mesmo commit.

### Fase 1: Comentários
- **Backend:** criar a entidade `Comentario`, o `ComentarioRepository`, o `ComentarioService` e o `ComentarioController`, além dos DTOs `ComentarioRequest` (só `texto`, rejeitando campos desconhecidos) e `ComentarioResponse` (com id, texto, autorNome, autorPerfil e datas, mas **sem e-mail**).
- **Rotas:**
  - `GET /api/postagens/{id}/comentarios`: lista os comentários ATIVO em ordem cronológica. Admin também vê os OCULTO.
  - `POST /api/postagens/{id}/comentarios`: qualquer usuário autenticado, só em postagem PUBLICADA.
  - `PATCH /api/comentarios/{id}`: só o autor.
  - `DELETE /api/comentarios/{id}`: autor ou admin. É exclusão lógica (status DELETADO).
  - `PATCH /api/comentarios/{id}/status`: admin; alterna entre ATIVO e OCULTO.
- **Regras:** texto entre 1 e 2000 caracteres, sem espaços nas pontas.
- **Frontend:** `client.js` (`comments`, `createComment`, `updateComment`, `deleteComment`), um painel de detalhes da postagem (`MaterialDetailModal`) com a lista e o formulário, e um contador de comentários no `MaterialCard`.

### Fase 2: Avaliações e ranking
- **Backend:** criar `Avaliacao`, `AvaliacaoRepository` e `AvaliacaoService`.
  - `PUT /api/postagens/{id}/avaliacao` com `{ nota }`: faz o upsert do voto do usuário logado, aplicando D1, D2, D3 e D8.
  - `GET /api/postagens/{id}/avaliacao`: devolve média, total de votos e o voto do usuário logado.
  - `DELETE /api/postagens/{id}/avaliacao`: remove o próprio voto.
  - A cada mudança, o service recalcula `pontuacao` e `score_relevancia` da postagem na mesma transação.
  - `PATCH /api/postagens/{id}/verificada`: professor ou admin (D6).
  - `GET /api/postagens?ordenar=relevancia|recentes`: o padrão continua sendo `recentes`.
  - O `PostagemResponse` ganha `pontuacao`, `totalAvaliacoes` e `totalComentarios`.
- **Fórmula (D5):** `score = (C·m + Σ peso·nota) / (C + Σ peso) + (verificada ? 0,5 : 0)`, com `C = 3` (votos "fictícios") e `m` = média global. Assim, uma postagem com um único voto 5 não passa à frente de outra com vinte votos 4,5.
- **Frontend:** estrelas no detalhe (o usuário dá e altera o próprio voto), média no card, seletor "Ordenar por relevância" no acervo e um selo "Verificado".

### Fase 3: Denúncias e moderação
- **Backend:** criar `Denuncia`, `DenunciaRepository` e `DenunciaService`.
  - `POST /api/postagens/{id}/denuncias` com `{ motivo, descricao }`: qualquer autenticado. Motivo OUTRO exige descrição. Só pode haver uma denúncia PENDENTE por usuário/postagem (senão, 409).
  - `GET /api/denuncias?status=PENDENTE`: admin.
  - `PATCH /api/denuncias/{id}` com `{ status: ANALISADA|REJEITADA, arquivarPostagem: bool }`: admin. Quando `arquivarPostagem=true`, a postagem passa a ARQUIVADA e some do acervo.
  - `PostagemService.excluirPostagem` passa a retornar 409 quando houver denúncia (D7).
  - Regra de permissão em `SecurityConfig` e no service.
- **Frontend:** botão "Denunciar" no detalhe (com modal de motivo), aba **Moderação** no `ManageCatalogModal` (só admin) com a fila de pendentes, e a ação "Arquivar" no card.

### Fase 4: Notificações (modelo derivado, D4 fase 1)
- **Backend:** `GET /api/notificacoes?desde=<ISO>` devolve, para o usuário logado:
  - comentários novos nas postagens dele;
  - avaliações novas nas postagens dele;
  - resultados de denúncias que ele mesmo abriu (ANALISADA/REJEITADA).

  A lista é montada por consultas nas tabelas existentes, ordenada por data e limitada a 50. Nenhuma tabela nova é criada.
- **Frontend:** um sino no cabeçalho com contador e lista. O "lido até" fica guardado em `localStorage` (é só um timestamp, nada sensível), e o sino é atualizado quando a aba volta ao foco, como já acontece com a sessão.
- **Limitação conhecida:** o estado de "lido" não acompanha o usuário entre navegadores. Se o grupo quiser isso, a Fase 5 cria a tabela `notificacao` por SQL revisado.

## 4. O que a entrega oferece (resumo)

Ao final das quatro fases:
- Alunos e professores **comentam** materiais, editam e apagam os próprios comentários, e o admin oculta os abusivos.
- Cada usuário dá **uma nota de 1 a 5** por material, com o voto de professor pesando mais. O card mostra a média e o número de votos.
- O acervo pode ser ordenado por **relevância** (média bayesiana mais o selo de verificado), e professores e admin marcam materiais como **verificados**.
- Qualquer usuário **denuncia** um material. O admin tem uma **fila de moderação** e pode arquivar o material denunciado. Postagens denunciadas não são mais apagadas por acidente.
- Cada usuário vê **notificações** do que aconteceu nos materiais dele e do desfecho das denúncias que fez.
- Tudo segue as convenções do projeto: regras nos services, erros `{status, mensagem}`, DTOs que rejeitam campos desconhecidos, respostas sem e-mail e sem mudanças no schema fora de SQL revisado.

## 5. Como testar

### Backend (`cd demo; .\mvnw.cmd test`, sem acessar o Supabase)
- **Unitários de service (Mockito)**, um por regra:
  - comentário vazio dá 400;
  - comentário em postagem RASCUNHO dá 400;
  - editar comentário de outro usuário dá 403;
  - nota 0 ou 6 dá 400;
  - avaliar a própria postagem dá 400;
  - segundo voto atualiza em vez de duplicar;
  - o peso do professor é aplicado;
  - fórmula do ranking com valores conhecidos (por exemplo, 1 voto 5 contra 20 votos 4,5);
  - denúncia OUTRO sem descrição dá 400;
  - denúncia PENDENTE duplicada dá 409;
  - aluno resolvendo denúncia dá 403;
  - excluir postagem denunciada dá 409.
- **Integração H2** (no estilo do `ApiIntegracaoTest`): fluxos completos por HTTP com sessão e CSRF:
  - aluno comenta, avalia e denuncia;
  - admin oculta o comentário e resolve a denúncia arquivando a postagem;
  - a postagem some do acervo;
  - o autor recebe as notificações;
  - as respostas não contêm `email` nem `senha`.
- `ServicesSupabaseIT` (rollback) só se o grupo pedir, para conferir que as entidades batem com o schema real (`ddl-auto=validate`).

### Frontend (`cd frontend`)
- `npm.cmd test`: funções novas do `client.js`, com a URL, o método, o corpo e o cabeçalho CSRF corretos.
- `npm.cmd run test:e2e` (Playwright com API simulada):
  - abrir um material, comentar e ver o comentário;
  - dar 4 estrelas e ver a média atualizada;
  - ordenar por relevância;
  - denunciar;
  - como admin, abrir Moderação e arquivar;
  - ver o contador do sino e zerá-lo ao abrir a lista.

### Teste manual (backend e frontend rodando)
1. Entrar como aluno A e publicar um material.
2. Entrar como aluno B, comentar e dar nota 5 no material.
3. Entrar como professor, dar nota 3 e marcar como verificado.
4. Conferir a média ponderada no card e a posição no acervo ordenado por relevância.
5. Como B, denunciar o material. Em seguida, tentar excluí-lo como A e conferir que aparece a mensagem de arquivar.
6. Como admin, resolver a denúncia arquivando o material.
7. Como A, conferir as notificações do comentário, da avaliação e do arquivamento.

## 6. Critérios de aceite

Uma fase só está pronta quando **todos** os itens valem:

1. As rotas da fase respondem conforme o §3, e os erros seguem `{ "status", "mensagem" }` com os códigos 400, 401, 403, 404 e 409 corretos.
2. As permissões estão garantidas no backend. Chamar a rota direto, sem a tela, com o perfil errado retorna 403.
3. Nenhuma resposta expõe e-mail, senha ou hash. Os DTOs de entrada rejeitam campos desconhecidos.
4. Não há mudança de schema fora de SQL novo revisado, e o Hibernate continua com `ddl-auto=validate` passando contra o Supabase.
5. A tela correspondente funciona com a API real, com estados de carregamento, erro e lista vazia, e interface em português.
6. `.\mvnw.cmd test`, `npm.cmd test` e `npm.cmd run test:e2e` passam, com testes novos cobrindo as regras da fase.
7. O roteiro manual do §5 roda do início ao fim sem erro.
8. `docs/PROJETO.md` e `demo/README_API.md` foram atualizados no mesmo PR.

Critérios específicos:
- **Comentários:** um comentário DELETADO ou OCULTO não aparece para não-admin, e o contador do card bate com a lista.
- **Avaliações e ranking:** um usuário tem no máximo um voto por postagem, e a ordenação por relevância bate com a fórmula da D5 em pelo menos um caso de teste com valores conhecidos.
- **Denúncias:** uma postagem denunciada não pode ser excluída (409), e arquivar pela moderação a tira do acervo sem apagar a denúncia.
- **Notificações:** o usuário só vê eventos das próprias postagens e das próprias denúncias, nunca os de outros.

## 7. Estimativa e ordem

| Fase | Depende de | Tamanho |
|------|-----------|---------|
| 1. Comentários | — | P |
| 2. Avaliações + ranking | — (pode correr em paralelo com a 1) | M |
| 3. Denúncias + moderação | — | M |
| 4. Notificações | 1, 2 e 3 | P |

As fases 1, 2 e 3 mexem em arquivos diferentes (exceto `client.js`, `MaterialCard` e o modal de detalhe, que a Fase 1 cria). Por isso, a Fase 1 deve entrar primeiro para as outras reaproveitarem o modal.
