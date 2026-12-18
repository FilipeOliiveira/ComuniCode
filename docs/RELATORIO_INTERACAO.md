# Relatório: comentários, avaliações, ranking, denúncias, moderação e notificações

> Branch `feature/interacao`, 2026-12-17. Plano original e decisões D1 a D9: [PLANO_INTERACAO.md](PLANO_INTERACAO.md).

## 1. Resumo

As quatro fases do plano foram implementadas no backend e no frontend:

| Fase | Entrega | Situação |
|------|---------|----------|
| 0. Banco | Migração `001_interacao.sql`: nota de 1 a 5, um voto por usuário, peso 3 para professores, denúncia de comentário, tabelas `visualizacao` e `notificacao` | ✅ Validada num PostgreSQL 16 local. ⚠️ **Falta aplicar no Supabase** (o projeto estava pausado, ver seção 6) |
| 1. Comentários | Criar, listar, editar, excluir (lógico), arquivar e moderar (ocultar/reexibir) | ✅ |
| 2. Avaliações e ranking | Nota de 1 a 5 com peso por perfil, média ponderada, score bayesiano, selo "verificado" e ordenação por relevância | ✅ |
| 3. Denúncias e moderação | Denúncia de material e de comentário, fila do admin, aceitar/rejeitar/arquivar, D7 e suspensão automática (D9) | ✅ |
| 4. Notificações | Tabela própria, sino no cabeçalho com contador, marcar como lida | ✅ |

Testes: **105 no backend** (14 novos), **29 unitários no frontend** (3 novos) e **13 Playwright** (3 novos), todos passando. Além disso, um teste de fumaça HTTP rodou contra o backend real ligado a um Postgres local, e a interface foi conferida no navegador contra esse mesmo backend.

## 2. Regras de negócio implementadas

### Comentários
- Só em material **PUBLICADO**, texto de 1 a 2000 caracteres.
- **Editar:** só o autor, e só enquanto o comentário estiver ATIVO e sem denúncia pendente. O selo "editado" aparece quando a data de atualização é posterior à de criação.
- **Excluir:** autor ou admin. A exclusão é lógica (status DELETADO) e é **bloqueada (409) se o comentário já recebeu denúncia**. Nesse caso, o comentário pode ser arquivado.
- **Arquivar:** autor ou admin. Na tela, o autor tem "Arquivar e escrever outro", que traz o texto antigo para o campo de novo comentário.
- **Moderar:** o admin oculta ou reexibe (ATIVO ⇄ OCULTO).
- Comentários OCULTO, SUSPENSO ou ARQUIVADO só aparecem para o autor e os admins.

### Avaliações e ranking
- Nota inteira de 1 a 5 (D1), um voto por usuário e material (D2, upsert: votar de novo troca a nota).
- Peso do voto (D3): aluno 1, professor 3 (vem de `professor.peso_avaliacao`, padrão 3) e admin 5.
- Ninguém avalia o próprio material (D8). Só materiais publicados recebem nota.
- `pontuacao` = média ponderada: Σ(peso·nota) / Σpeso.
- `score_relevancia` (D5, média bayesiana) = (C·m + Σ peso·nota) / (C + Σ peso) + 0,5 se verificada, com **C = 3** e **m** = média ponderada global do portal (3 enquanto não houver votos). Sem votos, o score é só o bônus. Isso evita que um material com uma única nota 5 passe na frente de outro com vinte notas 4,8.
- O selo "verificado" (D6) é dado ou retirado por professor ou admin.
- `GET /api/postagens?ordenar=relevancia` ordena por score. A tela tem o seletor "Ordenar por".

### Denúncias e moderação
- Motivos SPAM, OFENSIVO, PLAGIO e OUTRO (OUTRO exige descrição). Ninguém denuncia o próprio item (D8), e cada usuário tem no máximo uma denúncia pendente por item.
- **D7:** um item com qualquer denúncia **não pode ser excluído**, só arquivado. Com denúncia **pendente**, o item também não pode ser editado.
- **D9 (suspensão automática):** o item é suspenso quando **mais de 70%** de quem o viu o denunciou, com **no mínimo 10 visualizações**.
  - Quem viu um material: quem abriu `GET /api/postagens/{id}` ou baixou um anexo.
  - Quem viu um comentário: quem abriu o material depois que o comentário foi criado (por isso guardamos `ultima_visualizacao`).
  - Denúncias rejeitadas, do próprio autor e de admins não entram na conta.
  - Enquanto houver item suspenso, o autor recebe 403 ao criar **outro item do mesmo tipo** (material ou comentário). Arquivar o item suspenso libera.
  - O sistema reavalia a cada denúncia nova e a cada resolução. Se a porcentagem cair (por exemplo, quando o admin rejeita denúncias), o item volta a PUBLICADA/ATIVO.
- **Fila do admin** (botão "Moderação"): mostra alvo, motivo, autor, quem denunciou e "X de Y pessoas que viram denunciaram". O admin pode **Rejeitar**, **Aceitar** ou **Aceitar e arquivar o item**.
- Os limites são configuráveis: `portal.moderacao.percentual-suspensao=0.70` e `portal.moderacao.minimo-visualizacoes=10` (em `application.properties`).

### Notificações
| Evento | Quem recebe |
|--------|-------------|
| Novo comentário | Autor do material |
| Nova avaliação | Autor do material |
| Denúncia recebida | Todos os admins ativos |
| Denúncia resolvida | Quem denunciou |
| Item suspenso, reativado ou arquivado pelo admin | Autor do item |

Ações sobre o próprio item não geram notificação. Cada usuário só vê e marca as próprias notificações: a de outro usuário responde 404. O sino atualiza a cada 60 s e quando a aba volta ao foco.

### Visibilidade
- Materiais ARQUIVADA e SUSPENSA só aparecem para o autor (em "Meus materiais") e para os admins. Para os demais usuários, a rota responde 404.
- A visibilidade de RASCUNHO **não mudou**: ele continua aparecendo como antes. A política de rascunhos segue como decisão pendente.

## 3. Decisões tomadas durante a implementação

Decisões que o plano deixava em aberto e que foram tomadas sem consulta, como combinado:

1. **Abrir o material conta como visualização.** O card ganhou o botão "Avaliar e comentar", que abre o detalhe e chama `GET /api/postagens/{id}`. Baixar um anexo também conta.
2. **Ao excluir um material sem denúncia**, apagamos junto as avaliações, os comentários, as visualizações e as notificações dele. Com denúncia, a exclusão é bloqueada (D7), então o histórico de moderação nunca se perde.
3. **Denúncias de admins são aceitas, mas não contam para a suspensão** (o admin já pode agir diretamente).
4. **Professores existentes passam a ter peso 3** (a migração atualiza quem estava com 1), e novos professores já nascem com 3.
5. **Aceitar a denúncia não reativa nem suspende por si só:** a regra dos 70% é reavaliada. Só a opção "Aceitar e arquivar item" arquiva.
6. **"Arquivar e publicar nova versão"** arquiva o material e abre o formulário de envio já preenchido com o título e a descrição antigos.
7. **Banner de aviso:** quem tem material suspenso vê no topo do acervo que não consegue publicar até arquivá-lo.
8. **Notificações sem tempo real:** o sino consulta a API (a cada 60 s e no foco da aba), sem WebSocket. Fica como melhoria futura.

## 4. O que mudou no código

**Banco:** `demo/database/migracoes/001_interacao.sql`.

**Backend** (`demo/src/main/java/com/example/demo`):
- `model`: entidades `Comentario`, `Avaliacao`, `Denuncia`, `Visualizacao` e `Notificacao`. Novos status SUSPENSA/SUSPENSO/ARQUIVADO e o enum `TipoNotificacao`.
- `repository`: um repositório para cada entidade nova, com consultas de contagem em lote (sem N+1 na listagem).
- `services`: `ComentarioService`, `AvaliacaoService`, `DenunciaService`, `ModeracaoService` (visualizações e regra dos 70%), `NotificacaoService` e o utilitário `Perfis`. `PostagemService`, `PostagemApiService`, `AnexoService` e `PublicacaoService` passaram a aplicar D7, D9 e a visibilidade.
- `controller`: `ComentarioController`, `AvaliacaoController`, `DenunciaController` e `NotificacaoController`, além da rota de arquivar em `PostagemController`.
- `config/SecurityConfig`: `/api/denuncias/**` e `PATCH /api/comentarios/*/status` só para ADMIN; `PATCH /api/postagens/*/verificada` para PROFESSOR ou ADMIN. As mesmas regras também são checadas nos services.

**Frontend** (`frontend/src`):
- `api/client.js`: funções para todas as rotas novas, sempre com CSRF.
- `MaterialCard`: média, número de comentários, status "Suspensa", avisos de denúncia, Arquivar e "Arquivar e publicar nova versão". Editar e Excluir somem quando a regra não permite.
- `MaterialDetailModal` (novo): estrelas, selo de verificado, denúncia, comentários com editar/excluir/arquivar/ocultar/denunciar.
- `ModerationModal` (novo, só admin) e `NotificationBell` (novo, no cabeçalho).
- `CatalogPage`: ordenação, banner de suspensão, esconde arquivados e suspensos do acervo geral.

A referência das rotas está em [`demo/README_API.md`](../demo/README_API.md).

## 5. Como executar e testar

### Testes automáticos

```powershell
cd demo
.\mvnw.cmd test                                   # 105 testes (H2, não acessa o Supabase)
.\mvnw.cmd test "-Dtest=InteracaoApiTest,RegrasInteracaoTest"   # só os de interação
```

```powershell
cd frontend
npm.cmd test          # 29 testes unitários
npm.cmd run test:e2e  # 13 testes Playwright (Edge, API simulada)
npm.cmd run build
```

`InteracaoApiTest` usa limite de 3 visualizações para exercitar a suspensão com poucos usuários. `RegrasInteracaoTest` cobre as bordas da regra dos 70%, os pesos e o score.

### Rodar o sistema

1. Aplique a migração no Supabase (seção 6). Sem ela, o backend desta branch não sobe, porque o Hibernate valida o schema.
2. `cd demo` e `.\mvnw.cmd spring-boot:run` (porta 8081).
3. `cd frontend` e `npm.cmd run dev` (http://localhost:5173).

### Roteiro de teste manual (cerca de 10 minutos)

1. Como **aluno A**, publique um material. Como **aluno B**, abra "Avaliar e comentar", dê nota 4 e comente. O sino de A deve mostrar 2 notificações.
2. Como **professor**, dê nota 5 e marque o material como verificado. A média sobe mais que a nota de um aluno (peso 3). Em "Ordenar por: Relevância", o material sobe.
3. Como B, denuncie o material. Como A, confira que "Excluir" sumiu e "Editar" também (denúncia pendente). Arquivar continua disponível.
4. Como **admin**, abra "Moderação" e rejeite a denúncia. A pode voltar a editar, mas continua sem poder excluir.
5. Suspensão: com 10 contas que abriram o material e 8 denúncias (mais de 70%), o material fica "Suspensa", some do acervo e A vê o banner e recebe 403 ao publicar. A arquiva e volta a publicar.

Para testar a suspensão sem criar 10 contas, rode o backend com `--portal.moderacao.minimo-visualizacoes=3`.

### Validação feita contra Postgres real

Com o Docker (`postgres:16-alpine`), apliquei `criar_banco_portal.sql` + `001_interacao.sql`, subi o backend com `ddl-auto=validate` e rodei um teste de fumaça HTTP com os limites reais (70% e 10). Resultados:
- 7 de 10 denúncias não suspendem, 8 de 10 suspendem.
- Rejeitar uma denúncia reativa o material.
- Excluir item denunciado retorna 409, publicar com item suspenso retorna 403.
- A exclusão sem denúncia apaga os dados relacionados em cascata.
- A notificação de outro usuário retorna 404.

Também conferi a interface no navegador: média ponderada de 4,5, que foi para 4,78 com o voto do admin (peso 5).

## 6. Pendências desta entrega

- ⚠️ **Aplicar `001_interacao.sql` no Supabase.** Durante a implementação o banco recusou conexões ("connection to database not available"), o que indica que o projeto está **pausado**. Passos:
  1. Restaurar o projeto no painel do Supabase.
  2. SQL Editor > colar `demo/database/migracoes/001_interacao.sql` > executar uma única vez (a transação evita aplicação parcial).
  3. Conferir com `select count(*) from notificacao;` e `select count(*) from visualizacao;`.
- Merge da `feature/interacao` na `main` **só depois** da migração aplicada, porque o backend valida o schema ao iniciar.
- Melhorias sugeridas, fora do escopo desta entrega: paginação de comentários e notificações, notificação em tempo real e um painel com histórico de moderação. Estão listadas em [STATUS_E_PROXIMOS_PASSOS.md](STATUS_E_PROXIMOS_PASSOS.md).
