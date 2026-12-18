# Roteiro de apresentação: ComuniCode

> 4 pessoas, cerca de 20 minutos mais perguntas. Cada parte tem objetivo, falas-chave, o que mostrar na tela e a transição para a próxima.

| Parte | Tema | Tempo | Sugestão de quem apresenta |
|-------|------|-------|----------------------------|
| 1 | Mapeamento do problema | 4 min | Quem conduziu a ideia e o levantamento |
| 2 | Infraestrutura | 4 min | Filipe (Supabase, Storage, documentação, Git) |
| 3 | Lógica do backend e do frontend | 6 min | João Victor e Hyago (API, segurança, regras) |
| 4 | Demonstração do sistema | 6 min | Ana Luiza (interface) |

A coluna "sugestão" segue o histórico de commits; ajustem como preferirem.

---

## Parte 1: Mapeamento do problema (4 min)

**Objetivo:** mostrar que existe um problema real e quem ele afeta.

**Falas-chave**
- Hoje os materiais de estudo do curso ficam espalhados: grupos de WhatsApp, Drive pessoal, e-mail, SIGAA. Material antigo se perde a cada semestre.
- Não há como saber **qual material é confiável**: uma lista resolvida por um aluno e um resumo revisado pelo professor parecem iguais.
- Quem chega no curso não sabe por onde começar em cada disciplina.
- **Público:** alunos (consomem e compartilham), professores (publicam e validam) e coordenação (modera).

**Proposta:** um repositório único, organizado por **disciplina → conteúdo → material**, em que a comunidade avalia, comenta e a moderação garante a qualidade.

**Requisitos que saíram desse mapeamento** (mostrar num slide):
1. Organizar por disciplina, conteúdo e tag.
2. Upload de arquivos reais (PDF, slides, vídeo).
3. Confiabilidade: o voto do professor pesa mais e há um selo de "verificado".
4. Segurança: só a comunidade logada acessa; nada de banco exposto.
5. Moderação: denúncia e suspensão de conteúdo impróprio.

**Transição:** "Para atender esses requisitos, montamos esta infraestrutura…"

---

## Parte 2: Infraestrutura (4 min)

**Objetivo:** mostrar as peças e por que cada uma foi escolhida.

**Mostrar o diagrama** (do `PROJETO.md`):
```
Navegador ──► Vite/React (5173) ──/api──► Spring Boot (8081) ──► PostgreSQL (Supabase)
                                                   └──────────► Supabase Storage (bucket privado)
```

**Falas-chave**
- **PostgreSQL no Supabase:** 16 tabelas (usuários com herança, disciplinas, conteúdos, postagens, anexos, tags, comentários, avaliações, denúncias, visualizações e notificações).
- **Schema versionado à mão** em SQL (`criar_banco_portal.sql` mais migrações) e Hibernate em modo `validate`: o código **não altera o banco sozinho**, toda mudança é revisada pelo grupo.
- **RLS ativo** e acesso público revogado: o navegador **nunca** fala com o banco, só o backend.
- **Storage privado:** os arquivos não têm link público; o backend gera um link que expira em 60 segundos.
- **Git:** branches `feature/*`, PR para a `main`, mensagens padronizadas e documentação atualizada a cada entrega.
- **Testes automáticos:** 105 no backend (com banco H2 em memória, sem tocar no Supabase) e 42 no frontend (unitários e de navegador com Playwright).

**Mostrar rapidamente:** o painel do Supabase (tabelas e RLS) e o GitHub (branches e PR).

**Transição:** "Com a base pronta, vamos ver como o sistema funciona por dentro…"

---

## Parte 3: Lógica do backend e do frontend (6 min)

**Objetivo:** explicar as decisões de arquitetura e as regras de negócio mais interessantes.

### Backend (3 min)
- Camadas: **controller → service → repository**. As regras e permissões ficam nos services (mostrar `PostagemService` ou `ModeracaoService`).
- **Autenticação por sessão** com Spring Security: o cookie é HttpOnly e há proteção **CSRF**. A senha é guardada com BCrypt e nunca aparece numa resposta.
- **Perfis:** aluno, professor e administrador, com herança JOINED no banco (mesmo UUID).
- **Erros padronizados** `{ status, mensagem }` (400, 401, 403, 404, 409).
- **Três regras para destacar:**
  1. **Ranking bayesiano:** um material com uma única nota 5 não passa na frente de um com vinte notas 4,8. O voto pesa 1 (aluno), 3 (professor) ou 5 (admin), e o selo "verificado" soma 0,5.
     `score = (3·média_global + Σ peso·nota) / (3 + Σ peso) + bônus`
  2. **Denúncia não apaga histórico:** um item denunciado não pode ser excluído, só arquivado.
  3. **Suspensão automática:** se mais de 70% de quem **viu** o material o denunciou (com pelo menos 10 visualizações), ele sai do ar sozinho. O autor só volta a publicar depois de arquivá-lo. Se o admin rejeitar as denúncias, o material volta.

### Frontend (3 min)
- **React + Vite + Tailwind**, interface em português e tema escuro, responsiva (testada em largura de celular).
- Todas as chamadas passam por um único `api/client.js`, que cuida do cookie de sessão e do token CSRF. Nada sensível fica no `localStorage`.
- Componentes principais: `CatalogPage` (acervo e filtros), `MaterialCard`, `PublishMaterialModal` (upload), `MaterialDetailModal` (avaliar e comentar), `ModerationModal` e `NotificationBell`.
- A interface segue as regras do backend: botões que a regra não permite nem aparecem (por exemplo, "Excluir" num material denunciado), mas **quem decide é sempre o servidor**.
- **Testes de navegador** com a API simulada: login, filtros, publicação, avaliação, denúncia e moderação.

**Transição:** "Agora vamos ver tudo isso funcionando."

---

## Parte 4: Demonstração do sistema (6 min)

**Preparação (antes da apresentação):**
- Backend e frontend rodando. Dados de exemplo: 2 disciplinas, alguns materiais com notas e comentários.
- **Três abas ou janelas** já logadas: um aluno, um professor e o admin (aba anônima para cada sessão).
- Um PDF pequeno pronto para upload.
- **Plano B:** um vídeo curto gravado da demo e as capturas de `frontend/test-results/`, caso a rede ou o Supabase falhe.

**Sequência**
1. **Login do aluno** → acervo. Mostrar a busca sem acento ("arvores") e os filtros por disciplina e formato. *(1 min)*
2. **Publicar material:** escolher disciplina, conteúdo e tag e enviar o PDF. O card aparece no acervo. *(1 min)*
3. **Professor** abre outro material: dá nota 5 e marca como **verificado**. Mudar para "Ordenar por: Relevância" e mostrar o material subindo. *(1 min)*
4. **Aluno** comenta. O **sino** do autor acende com a notificação. *(1 min)*
5. **Denúncia:** o aluno denuncia um material. No card do autor, "Excluir" some e aparece "Arquivar". *(1 min)*
6. **Admin** abre a **Moderação**: mostra "X de Y pessoas que viram denunciaram", rejeita ou aceita e arquiva. Mencionar a suspensão automática dos 70%. *(1 min)*

**Fechamento:** voltar ao slide de requisitos e marcar cada um como atendido.

---

## Encerramento (30 s, quem abriu a apresentação)

- Recapitular: um repositório único, confiável (com peso do professor e selo de verificado), seguro (banco fechado e sessão com CSRF) e moderado pela comunidade.
- **Próximos passos** (de [STATUS_E_PROXIMOS_PASSOS.md](STATUS_E_PROXIMOS_PASSOS.md)): deploy com HTTPS, gestão de usuários pelo admin, perfil e troca de senha, política de rascunhos, paginação e CI.

## Perguntas prováveis e respostas curtas

| Pergunta | Resposta |
|----------|----------|
| Por que não usar o Supabase Auth? | Queríamos controle das regras de perfil no backend e o banco fechado para o navegador. O Spring Security já resolve sessão, CSRF e BCrypt. |
| E se um grupo combinar de denunciar um material bom? | Precisa ser mais de 70% de quem viu, com no mínimo 10 visualizações. O admin pode rejeitar as denúncias e o material volta automaticamente. |
| Por que o voto do professor vale mais? | Para dar confiabilidade acadêmica. Os pesos são configuráveis no banco (`peso_avaliacao`). |
| Por que média bayesiana em vez da média simples? | A média simples coloca um material com um único voto 5 no topo. A bayesiana puxa para a média geral até haver votos suficientes. |
| Como garantem que o frontend não burla a regra? | Toda regra é checada no service do backend. A interface só esconde o botão por usabilidade. |
| O sistema está no ar? | Ainda roda localmente com o banco na nuvem. O deploy com HTTPS é o próximo passo. |

## Itens ainda não implementados (citar como sugestões, se perguntarem)

- Gestão de usuários pelo admin (desativar conta), troca e recuperação de senha.
- Edição de tags e anexos de material publicado; edição e exclusão de disciplinas, conteúdos e tags.
- Paginação, busca no servidor, notificações em tempo real e painel de estatísticas.
- Deploy, CI e migrações automáticas (Flyway).
