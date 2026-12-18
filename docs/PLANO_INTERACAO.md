# Plano de ação: comentários, avaliações, denúncias, ranking e notificações

> Status: **implementado** (fases 0 a 4, backend e frontend), desenvolvido na branch `feature/interacao` e já integrado à `main`. O que foi entregue, as decisões tomadas durante a implementação e como testar estão em [RELATORIO_INTERACAO.md](RELATORIO_INTERACAO.md). A migração 001 foi validada num Postgres local e aplicada no Supabase.
> Plano escrito em 2026-12-17; decisões do grupo registradas em 2026-12-17.
> Migração do banco: [`demo/database/migracoes/001_interacao.sql`](../demo/database/migracoes/001_interacao.sql) (aprovada e aplicada no Supabase).

## 1. Ponto de partida

| Item | O que já existe | O que falta |
|------|-----------------|-------------|
| Comentários | Tabela `comentario` e enum `StatusComentario` (ATIVO, OCULTO, DELETADO) | Entidade, repositório, service, controller, DTOs, tela e o status ARQUIVADO |
| Avaliações | Tabela `avaliacao` (`nota`, `peso`) e `professor.peso_avaliacao` | Tudo acima, além das regras de nota e voto |
| Denúncias | Tabela `denuncia` (só de postagem) e enums `MotivoDenuncia` / `StatusDenuncia` | Tudo acima, a denúncia de comentário (migração), a fila de moderação e a suspensão automática |
| Visualizações | Nada | Tabela `visualizacao` (migração), base da suspensão automática (D9) |
| Ranking | Colunas `postagem.pontuacao`, `score_relevancia` e `verificada`, mais o índice `idx_postagem_ranking` | Cálculo, ordenação na API e na tela |
| Notificações | Nada | Tabela `notificacao` (migração), API e tela |

Observação: `denuncia.postagem_id` é `ON DELETE RESTRICT`. Hoje, o `DELETE /api/postagens/{id}` de uma postagem com denúncia falha no banco. A regra D7 resolve isso.

## 2. Decisões do grupo

| # | Decisão | Definição |
|---|---------|-----------|
| D1 | Escala da nota | Inteiro de **1 a 5**: validado no service e garantido por CHECK no banco (migração) |
| D2 | Voto por usuário | **Um voto por usuário e postagem**. Avaliar de novo sobrescreve (upsert), com índice único no banco (migração) |
| D3 | Peso do voto | **Aluno = 1, professor = 3, admin = 5**. O peso é gravado em `avaliacao.peso` no momento do voto. Os professores passam a ser cadastrados com `peso_avaliacao = 3`, e a migração atualiza os que já existem |
| D4 | Notificações | **Tabela `notificacao` no banco** (migração), com o estado de "lida" salvo no servidor |
| D5 | Fórmula do ranking | `pontuacao` = média ponderada das notas. `score_relevancia` = média bayesiana mais um bônus se `verificada` (ver §3, Fase 2) |
| D6 | Quem marca `verificada` | Professor ou admin |
| D7 | Item com denúncia | **Excluir:** uma postagem ou comentário com qualquer denúncia não é apagado. A API responde **409** com a mensagem "item possui denúncia; arquive-o" (o banco já impede, com `ON DELETE RESTRICT`, e o histórico é preservado). **Editar:** fica bloqueado só enquanto houver denúncia **PENDENTE**. **Arquivar** é sempre permitido ao autor |
| D8 | Autoavaliação / autodenúncia | Proibidas (400) |
| D9 | Suspensão automática | Quando **mais de 70%** de quem visualizou um item o denunciou, o item é **suspenso** automaticamente: sai do acervo, o autor é notificado e fica **impedido de publicar novas postagens** (ou novos comentários, se o item suspenso for um comentário) até **arquivar** o item suspenso. Detalhes da regra abaixo |

### Regra de suspensão (D9)

- **Quem viu uma postagem:** usuários distintos com registro na tabela `visualizacao` da postagem. O registro é criado na primeira vez que o usuário abre o detalhe (`GET /api/postagens/{id}`) ou baixa um anexo, e a `ultima_visualizacao` é atualizada a cada nova abertura.
- **Quem viu um comentário:** usuários que abriram a postagem onde ele está **depois** que o comentário foi publicado (`ultima_visualizacao >= comentario.data_criacao`). Quem só viu a postagem antes de o comentário existir não entra na conta.
- **Quem denunciou:** usuários distintos com denúncia **PENDENTE ou ANALISADA** contra o item. Denúncias REJEITADAS pelo admin não contam. Denunciar registra a visualização, se ainda não existir, então quem denunciou sempre está entre quem viu.
- **Ficam fora das duas contas:** o autor do item e os admins (o admin modera direto, sem "votar").
- **Fórmula:** suspende se `denunciantes / visualizadores > 0,70` **e** `visualizadores ≥ 10` (mínimo proposto, para que 1 visualização com 1 denúncia não dê 100%).
- **Parâmetros:** os dois valores ficam em `application.properties` (`portal.moderacao.percentual-suspensao=0.70` e `portal.moderacao.minimo-visualizacoes=10`), para o grupo ajustar sem mexer no código.
- **Quando recalcula:** a cada denúncia nova e a cada denúncia resolvida pelo admin.
- **Status:** postagem → `SUSPENSA` e comentário → `SUSPENSO`. São valores novos dos enums Java; as colunas são VARCHAR sem CHECK, então não muda o banco.
- **Saída da suspensão:**
  - o **autor arquiva** (SUSPENSA → ARQUIVADA), o que libera novas publicações; ou
  - o **admin rejeita** denúncias até a proporção cair abaixo de 70%, e o item volta a PUBLICADA/ATIVO, com notificação ao autor.
- **Enquanto suspenso:** o autor não edita o item, só o arquiva. `POST /api/postagens` (ou `POST .../comentarios`) responde **403** com a mensagem "você tem um item suspenso; arquive-o para publicar de novo".

> **Confirmado em 2026-12-17:** mínimo de 10 visualizações, e o bloqueio vale só para o mesmo tipo (postagem suspensa bloqueia novas postagens; comentário suspenso bloqueia novos comentários).
>
> **Também confirmado:** para um comentário, "quem viu" é quem abriu a postagem depois que ele foi publicado.

## 3. Plano de ação por fase

Cada fase é um PR separado para a `main`, com o `PROJETO.md` e o `demo/README_API.md` atualizados no mesmo commit.

### Fase 0: Migração do banco
- O grupo revisa `demo/database/migracoes/001_interacao.sql`. Ela faz o seguinte:
  - cria o CHECK de nota de 1 a 5;
  - cria o índice único de voto;
  - atualiza o peso dos professores para 3;
  - adiciona `denuncia.comentario_id` e os índices de denúncia PENDENTE única;
  - cria a tabela `visualizacao` (D9);
  - cria a tabela `notificacao` com RLS.
- Depois da aprovação, alguém aplica a migração no Supabase **antes** de qualquer PR que mapeie as colunas novas, porque o `ddl-auto=validate` derruba o backend se a entidade não bater com o banco.
- No mesmo PR, o backend passa a cadastrar professores com `peso_avaliacao = 3` (`CadastroProfessorRequest`).

### Fase 1: Comentários
- **Backend:** entidade `Comentario`, `ComentarioRepository`, `ComentarioService` e `ComentarioController`, além dos DTOs `ComentarioRequest` (só `texto`, rejeitando campos desconhecidos) e `ComentarioResponse` (id, texto, autorNome, autorPerfil, status e datas, **sem e-mail**). O enum `StatusComentario` ganha **ARQUIVADO**, sem mudança de banco (a coluna é VARCHAR sem CHECK).
- **Rotas:**
  - `GET /api/postagens/{id}/comentarios`: lista os comentários ATIVO em ordem cronológica. Admin também vê os OCULTO e os ARQUIVADO.
  - `POST /api/postagens/{id}/comentarios`: qualquer autenticado, só em postagem PUBLICADA.
  - `PATCH /api/comentarios/{id}`: só o autor, e só se o comentário não tiver denúncia PENDENTE nem estiver SUSPENSO (D7/D9; senão 409).
  - `DELETE /api/comentarios/{id}`: autor ou admin, exclusão lógica (DELETADO). Comentário com denúncia retorna 409 (D7).
  - `PATCH /api/comentarios/{id}/arquivar`: autor ou admin; o status passa a ARQUIVADO.
  - `PATCH /api/comentarios/{id}/status`: admin; alterna entre ATIVO e OCULTO.
- **Regras:** texto entre 1 e 2000 caracteres, sem espaços nas pontas.
- **Frontend:** `client.js` (`comments`, `createComment`, `updateComment`, `deleteComment`, `archiveComment`), um painel de detalhes da postagem (`MaterialDetailModal`) com a lista e o formulário, e um contador no `MaterialCard`. Em comentário com denúncia, o autor vê "Arquivar" no lugar de "Editar/Excluir".

### Fase 2: Avaliações e ranking
- **Backend:** `Avaliacao`, `AvaliacaoRepository` e `AvaliacaoService`.
  - `PUT /api/postagens/{id}/avaliacao` com `{ nota }`: faz o upsert do voto do usuário logado (D1, D2, D8). O peso segue o perfil (D3): aluno 1, professor `peso_avaliacao` (3), admin 5.
  - `GET /api/postagens/{id}/avaliacao`: devolve média, total de votos e o voto do próprio usuário.
  - `DELETE /api/postagens/{id}/avaliacao`: remove o próprio voto.
  - A cada mudança, o service recalcula `pontuacao` e `score_relevancia` na mesma transação.
  - `PATCH /api/postagens/{id}/verificada`: professor ou admin (D6).
  - `GET /api/postagens?ordenar=relevancia|recentes`: o padrão continua sendo `recentes`.
  - O `PostagemResponse` ganha `pontuacao`, `totalAvaliacoes` e `totalComentarios`.
- **Fórmula (D5):** `score = (C·m + Σ peso·nota) / (C + Σ peso) + (verificada ? 0,5 : 0)`, com `C = 3` e `m` = média global das notas. Assim, um único voto 5 não passa à frente de vinte votos 4,5.
- **Frontend:** estrelas no detalhe, média e número de votos no card, seletor "Ordenar por relevância" e selo "Verificado".

### Fase 3: Denúncias, suspensão, arquivamento e moderação
- **Backend:** `Denuncia` (com `comentario` opcional), `DenunciaRepository`, `DenunciaService`, `Visualizacao`, `VisualizacaoRepository` e `ModeracaoService` (cálculo da D9).
  - O `GET /api/postagens/{id}` e o download de anexo registram a visualização: criam a linha na primeira vez e depois só atualizam a `ultima_visualizacao`. O frontend chama o `GET` ao abrir o detalhe.
  - Depois de cada denúncia criada ou resolvida, o `ModeracaoService` recalcula a proporção e suspende ou reativa o item (D9), na mesma transação.
  - `POST /api/postagens` e `POST /api/postagens/{id}/comentarios` retornam 403 se o autor tiver um item SUSPENSA/SUSPENSO do mesmo tipo.
  - `POST /api/postagens/{id}/denuncias` e `POST /api/comentarios/{id}/denuncias` com `{ motivo, descricao }`: qualquer autenticado, exceto o autor (D8). Motivo OUTRO exige descrição. Repetir uma denúncia PENDENTE do mesmo usuário para o mesmo alvo retorna 409.
  - `GET /api/denuncias?status=PENDENTE`: admin.
  - `PATCH /api/denuncias/{id}` com `{ status: ANALISADA|REJEITADA, arquivarItem: bool }`: admin. Com `arquivarItem=true`, a postagem passa a ARQUIVADA (ou o comentário a ARQUIVADO) e sai do acervo.
  - `PATCH /api/postagens/{id}/arquivar`: autor ou admin; a postagem (PUBLICADA ou SUSPENSA) passa a ARQUIVADA (D7/D9).
  - D7 aplicado: `PostagemService` bloqueia excluir postagem com qualquer denúncia e editar postagem com denúncia PENDENTE (409, com orientação para arquivar).
  - O acervo (`GET /api/postagens`) não lista postagens ARQUIVADA nem SUSPENSA. "Meus materiais" mostra as do autor com o selo "Arquivada" ou "Suspensa".
  - A fila de moderação mostra, para cada item, visualizadores, denunciantes e a porcentagem atual.
- **Frontend:** botão "Denunciar" na postagem e em cada comentário (modal de motivo), aba **Moderação** no `ManageCatalogModal` (só admin) e um aviso no topo do acervo quando o usuário tem um item suspenso. Para o autor de um item denunciado ou suspenso, aparece a ação **"Arquivar e publicar nova versão"**: ela arquiva o item e abre o `PublishMaterialModal` (ou o campo de comentário) já preenchido com o conteúdo antigo para correção.

### Fase 4: Notificações (tabela `notificacao`, D4)
- **Backend:** entidade `Notificacao`, enum `TipoNotificacao` (NOVO_COMENTARIO, NOVA_AVALIACAO, DENUNCIA_RECEBIDA, DENUNCIA_RESOLVIDA, ITEM_SUSPENSO, ITEM_REATIVADO, ITEM_ARQUIVADO), `NotificacaoRepository` e `NotificacaoService`. Os services das fases 1 a 3 criam as notificações **na mesma transação** do evento:

  | Evento | Quem recebe |
  |--------|-------------|
  | Novo comentário | Autor da postagem |
  | Nova avaliação | Autor da postagem |
  | Nova denúncia | Todos os admins (sem identificar o denunciante para o autor) |
  | Denúncia resolvida | Quem denunciou |
  | Item suspenso automaticamente (D9) | Autor do item e admins |
  | Item reativado (proporção caiu abaixo de 70%) | Autor do item |
  | Item arquivado pela moderação | Autor do item |

  Ninguém recebe notificação de ação própria.
- **Rotas:**
  - `GET /api/notificacoes?naoLidas=true`: só as do usuário logado, as mais recentes primeiro, limitadas a 50.
  - `GET /api/notificacoes/contagem`: devolve `{ naoLidas }`.
  - `PATCH /api/notificacoes/{id}/lida`: só o destinatário; de outro usuário retorna 404.
  - `PATCH /api/notificacoes/lidas`: marca todas como lidas.
- **Frontend:** sino no cabeçalho com o contador de não lidas (atualizado ao carregar e quando a aba volta ao foco). Clicar numa notificação marca como lida e abre o material.

## 4. O que a entrega oferece (resumo)

- Alunos e professores **comentam** materiais, editam e apagam os próprios comentários, e o admin oculta os abusivos.
- Cada usuário dá **uma nota de 1 a 5** por material. O voto pesa 1 (aluno), 3 (professor) ou 5 (admin), e o card mostra a média e o número de votos.
- O acervo pode ser ordenado por **relevância** (média bayesiana mais o selo de verificado). Professores e admin marcam materiais como **verificados**.
- Postagens e comentários podem ser **denunciados**. O admin tem uma **fila de moderação**. Um item denunciado não pode ser apagado (e não pode ser editado enquanto a denúncia estiver pendente), mas o autor pode **arquivá-lo e publicar uma versão nova**, e o histórico da denúncia é preservado.
- **Suspensão automática:** quando mais de 70% de quem viu um item o denuncia (com pelo menos 10 visualizações), o item sai do ar e o autor só volta a publicar depois de arquivá-lo. O admin pode reverter rejeitando as denúncias.
- Cada usuário recebe **notificações** persistentes (comentários e avaliações nos seus materiais, desfecho das suas denúncias, arquivamentos), com o estado de "lida" salvo no servidor.
- Tudo segue as convenções: regras nos services, erros `{status, mensagem}`, DTOs que rejeitam campos desconhecidos, respostas sem e-mail, e banco alterado só por SQL revisado.

## 5. Como testar

### Backend (`cd demo; .\mvnw.cmd test`, sem acessar o Supabase)
- **Unitários de service (Mockito):**
  - comentário vazio dá 400;
  - comentário em postagem RASCUNHO dá 400;
  - editar comentário de outro usuário dá 403;
  - nota 0 ou 6 dá 400;
  - avaliar a própria postagem dá 400;
  - segundo voto atualiza em vez de duplicar;
  - o peso gravado é 1, 3 ou 5 conforme o perfil;
  - fórmula do ranking com valores conhecidos;
  - denúncia OUTRO sem descrição dá 400;
  - denunciar o próprio item dá 400;
  - denúncia PENDENTE duplicada dá 409;
  - aluno resolvendo denúncia dá 403;
  - excluir postagem/comentário com qualquer denúncia dá 409;
  - editar com denúncia PENDENTE dá 409, e com denúncia só REJEITADA é permitido;
  - arquivar postagem denunciada funciona e a tira do acervo;
  - suspensão (D9), com o mínimo de 10 visualizações:
    - 10 visualizadores e 7 denunciantes (70%) **não** suspende; 8 (80%) suspende;
    - 9 visualizadores e 9 denunciantes **não** suspende (abaixo do mínimo);
    - autor e admins não entram na conta;
    - denúncia REJEITADA sai da conta e pode reativar o item;
    - denunciar registra a visualização (ou atualiza a `ultima_visualizacao`);
    - comentário: quem só abriu a postagem antes do comentário não conta, e quem voltou depois conta;
  - autor com postagem SUSPENSA recebe 403 ao publicar e volta a publicar depois de arquivar;
  - o mesmo vale para comentário SUSPENSO e novos comentários;
  - cada evento gera a notificação certa para o destinatário certo;
  - não há notificação de ação própria;
  - marcar como lida uma notificação de outro usuário dá 404.
- **Integração H2** (no estilo do `ApiIntegracaoTest`): fluxo completo por HTTP com sessão e CSRF:
  - aluno comenta, avalia e denuncia;
  - o autor tenta excluir, recebe 409, arquiva e publica uma nova versão;
  - admin resolve a denúncia;
  - as notificações chegam e são marcadas como lidas;
  - as respostas não contêm `email` nem `senha`.
- **Contra o schema real** (só com autorização do grupo): `ServicesSupabaseIT` com rollback, depois de aplicada a migração, para confirmar que o `ddl-auto=validate` passa com as entidades novas.

### Frontend (`cd frontend`)
- `npm.cmd test`: funções novas do `client.js` (URL, método, corpo e cabeçalho CSRF).
- `npm.cmd run test:e2e` (Playwright com API simulada):
  - comentar;
  - dar estrelas e ver a média;
  - ordenar por relevância;
  - denunciar postagem e comentário;
  - como autor, "Arquivar e publicar nova versão";
  - como admin, resolver na Moderação;
  - o sino mostra o contador e zera ao marcar como lidas.

### Teste manual (backend e frontend rodando, migração aplicada)
1. Como aluno A, publicar um material.
2. Como aluno B, comentar e dar nota 5.
3. Como professor, dar nota 3 e marcar como verificado. Conferir a média ponderada `(5·1 + 3·3) / 4 = 3,5` e a posição no ranking.
4. Como A, conferir as notificações do comentário e das duas avaliações.
5. Como B, denunciar o material.
6. Como A, tentar excluir: deve aparecer a mensagem de arquivar. Usar "Arquivar e publicar nova versão" e conferir que a versão antiga sumiu do acervo e a nova apareceu.
7. Como admin, ver a notificação da denúncia e resolvê-la na Moderação.
8. Como B, conferir a notificação do resultado.
9. Repetir os passos 5 e 6 com um comentário.
10. **Suspensão:** com os parâmetros reduzidos para o teste (`minimo-visualizacoes=3`), publicar como A. Abrir o detalhe com B, C e D e denunciar com os três: a postagem deve sumir do acervo e A deve receber a notificação.
11. Como A, tentar publicar outro material: deve dar o aviso de item suspenso. Arquivar o item suspenso e publicar de novo com sucesso.
12. Repetir o passo 10, mas como admin rejeitar duas denúncias: a postagem deve voltar ao acervo.

## 6. Critérios de aceite

Uma fase só está pronta quando **todos** os itens valem:

1. As rotas respondem conforme o §3, e os erros seguem `{ "status", "mensagem" }` com 400, 401, 403, 404 e 409 corretos.
2. As permissões estão garantidas no backend: chamar a rota direto com o perfil errado retorna 403.
3. Nenhuma resposta expõe e-mail, senha ou hash. Os DTOs de entrada rejeitam campos desconhecidos.
4. O banco muda só pela migração `001_interacao.sql` revisada e aplicada, e o backend sobe com `ddl-auto=validate` contra o Supabase.
5. A tela funciona com a API real, com estados de carregamento, erro e lista vazia, e interface em português.
6. `.\mvnw.cmd test`, `npm.cmd test` e `npm.cmd run test:e2e` passam, com testes novos cobrindo as regras da fase.
7. O roteiro manual do §5 correspondente à fase roda sem erro.
8. `docs/PROJETO.md` e `demo/README_API.md` foram atualizados no mesmo PR.

Critérios específicos:
- **Fase 0:** a migração aplica sem erro num banco com o schema atual, e o backend atual (sem as entidades novas) continua subindo.
- **Comentários:** comentário DELETADO, OCULTO ou ARQUIVADO não aparece para não-admin, e o contador do card bate com a lista.
- **Avaliações e ranking:** no máximo um voto por usuário e postagem (garantido também pelo banco). O peso gravado corresponde ao perfil, e a ordenação bate com a fórmula da D5 em um caso de teste com valores conhecidos.
- **Denúncias:** item com denúncia não pode ser excluído (409), nem editado enquanto houver denúncia PENDENTE. Arquivar o tira do ar sem apagar a denúncia, e o autor consegue publicar a nova versão em seguida.
- **Suspensão:** o item é suspenso **se e somente se** denunciantes válidos / visualizadores > 70% e visualizadores ≥ mínimo, excluídos o autor e os admins. Os casos-limite do §5 passam. O autor com item suspenso não publica (403) até arquivá-lo, e o item volta ao ar quando o admin rejeita denúncias suficientes. Os parâmetros são lidos do `application.properties`.
- **Notificações:** cada evento da tabela da Fase 4 gera exatamente uma notificação para o destinatário certo. O usuário só vê e só altera as próprias notificações, e o estado de "lida" persiste entre navegadores.

## 7. Ordem e tamanho

| Fase | Depende de | Tamanho |
|------|-----------|---------|
| 0. Migração | Revisão do grupo | P |
| 1. Comentários | 0 (só para o status ARQUIVADO e a denúncia de comentário, que entram na Fase 3) | P |
| 2. Avaliações + ranking | 0 | M |
| 3. Denúncias + suspensão + arquivamento + moderação | 0 e 1 | G |
| 4. Notificações | 0, 1, 2 e 3 | M |

A Fase 1 cria o modal de detalhe que as fases 2 e 3 reaproveitam, então deve entrar primeiro. A Fase 2 pode correr em paralelo com a 1, se o grupo combinar quem mexe em `client.js` e `MaterialCard`.
