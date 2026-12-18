# API: autenticacao e operacoes principais

## Executar

Use JDK 25 e configure `DB_URL`, `DB_USERNAME` e `DB_PASSWORD` em `demo/.env`
ou no ambiente. O `.env.example` contem apenas placeholders. Ao executar na
pasta `demo`, o perfil `supabase` importa `.env` como arquivo de propriedades:
use linhas `CHAVE=valor`, sem aspas. Variaveis de ambiente tem prioridade.
As configuracoes de depuracao do VS Code tambem carregam o mesmo arquivo.

```powershell
.\mvnw.cmd spring-boot:run
```

A API usa a porta 8081. O schema existente deve estar criado no Supabase;
Hibernate apenas valida as tabelas. Nenhuma migracao ou carga e executada por estas rotas.
As senhas anteriormente presentes em arquivos devem ser trocadas no Supabase:
remover do codigo nao revoga a credencial nem remove o historico do Git.

## Login por sessao

1. `GET /api/auth/csrf` retorna `{ "headerName": "X-CSRF-TOKEN", "token": "..." }`.
   Preserve o cookie de sessao recebido.
2. `POST /api/auth/login` recebe **application/x-www-form-urlencoded** com campos
   `email` e `senha`, cookie e cabecalho CSRF. Sucesso: 204; credenciais invalidas
   ou usuario inativo: 401 com a mesma mensagem.
3. Busque um novo token em `/api/auth/csrf` depois do login: o token anterior expira.
4. Envie o cookie em todas as chamadas e o token nos metodos POST, PATCH e DELETE.
5. `GET /api/auth/me` retorna id, nome, email, perfil e ativo; nunca senha ou hash.
6. `POST /api/auth/logout` com CSRF invalida a sessao e retorna 204.
   Busque outro token antes de um novo login/cadastro.

Exemplo JavaScript com frontend servido na mesma origem (ou proxy de desenvolvimento):

```javascript
let csrf = await fetch('/api/auth/csrf', { credentials: 'include' }).then(r => r.json());
const login = await fetch('/api/auth/login', {
  method: 'POST',
  credentials: 'include',
  headers: { [csrf.headerName]: csrf.token },
  body: new URLSearchParams({ email, senha })
});
if (!login.ok) throw new Error('Falha no login');
csrf = await fetch('/api/auth/csrf', { credentials: 'include' }).then(r => r.json());
const usuario = await fetch('/api/auth/me', { credentials: 'include' }).then(r => r.json());
```

Sessao em memoria, expirada apos 30 minutos de inatividade. Reiniciar a aplicacao
encerra as sessoes. Cookies HttpOnly e SameSite=Lax; em HTTPS de producao use
`SESSION_COOKIE_SECURE=true`. CORS entre origens ainda nao foi habilitado: configure
uma origem explicita quando houver um frontend separado. As permissoes sao
carregadas no login; alteracoes de perfil exigem nova sessao.

O frontend React em `../frontend` usa um proxy de `/api` para a porta 8081 no
desenvolvimento e no preview. Abra a interface pelo Vite e use sempre o mesmo
host (localhost ou 127.0.0.1), pois os cookies pertencem ao host do navegador.
Veja [como iniciar os dois processos](../frontend/README.md).

## Rotas

Salvo o login, os corpos de requisicao sao JSON. Campos desconhecidos sao rejeitados
com 400, incluindo tentativas de enviar `criador`, `senhaHash`, `perfil` ou pontuacao.
Todo POST requer CSRF, inclusive o cadastro publico.

| Metodo e rota | Acesso | Corpo ou filtros |
| --- | --- | --- |
| GET /api/auth/csrf | Publico | Token CSRF |
| POST /api/auth/cadastro/aluno | Publico | nome, email, senha, matricula, semestreAtual |
| POST /api/auth/cadastro/professor | Admin | nome, email, senha, registro, titulacao opcional |
| POST /api/auth/login | Publico | Formulario email e senha |
| GET /api/auth/me | Autenticado | Usuario atual |
| POST /api/auth/logout | Sessao | Sem corpo |
| GET /api/disciplinas | Autenticado | Filtro opcional nome |
| GET /api/disciplinas/{id} | Autenticado | UUID |
| POST /api/disciplinas | Admin | nome, codigo, descricao, cargaHoraria, periodo |
| GET /api/conteudos | Autenticado | disciplinaId obrigatorio |
| GET /api/conteudos/{id} | Autenticado | UUID |
| POST /api/conteudos | Professor ou admin | titulo, descricao, ordem opcional, disciplinaId |
| GET /api/tags | Autenticado | Lista |
| GET /api/tags/busca | Autenticado | nome obrigatorio |
| POST /api/tags | Professor ou admin | nome |
| GET /api/postagens | Autenticado | Um filtro opcional: conteudoId, autorId ou tagId; `ordenar=recentes` (padrao) ou `relevancia` |
| GET /api/postagens/{id} | Autenticado | UUID; registra a visualizacao (base da suspensao) |
| POST /api/postagens (JSON) | Autenticado | Exemplo abaixo; cria RASCUNHO com anexos externos |
| POST /api/postagens (multipart) | Autenticado | Partes `dados` (JSON) e `arquivos` (1 a 5); publica com upload real |
| GET /api/anexos/{id}/arquivo | Autenticado | Redireciona (302) para link temporario de 60 s no Storage |
| PATCH /api/postagens/{id} | Autor ou admin | titulo obrigatorio, descricao opcional |
| DELETE /api/postagens/{id} | Autor ou admin | Sem corpo; 409 se o item ja recebeu denuncia |
| PATCH /api/postagens/{id}/arquivar | Autor ou admin | Sem corpo; unico caminho para item denunciado |
| GET /api/postagens/{id}/comentarios | Autenticado | Lista (ocultos/suspensos so para autor e admin) |
| POST /api/postagens/{id}/comentarios | Autenticado | texto (1 a 2000 caracteres); so em postagem PUBLICADA |
| PATCH /api/comentarios/{id} | Autor | texto; 409 com denuncia pendente ou suspenso |
| DELETE /api/comentarios/{id} | Autor ou admin | Exclusao logica; 409 se ja recebeu denuncia |
| PATCH /api/comentarios/{id}/arquivar | Autor ou admin | Sem corpo |
| PATCH /api/comentarios/{id}/status | Admin | status: ATIVO ou OCULTO |
| POST /api/comentarios/{id}/denuncias | Autenticado (nao o autor) | motivo, descricao (obrigatoria se OUTRO) |
| GET /api/postagens/{id}/avaliacao | Autenticado | Media ponderada, total, minhaNota, score, verificada |
| PUT /api/postagens/{id}/avaliacao | Autenticado (nao o autor) | nota de 1 a 5; um voto por usuario (cria ou troca) |
| DELETE /api/postagens/{id}/avaliacao | Autenticado | Remove o proprio voto |
| PATCH /api/postagens/{id}/verificada | Professor ou admin | verificada (true/false) |
| POST /api/postagens/{id}/denuncias | Autenticado (nao o autor) | motivo (SPAM, OFENSIVO, PLAGIO, OUTRO), descricao |
| GET /api/denuncias | Admin | Filtro opcional status (PENDENTE, ANALISADA, REJEITADA) |
| PATCH /api/denuncias/{id} | Admin | status (ANALISADA ou REJEITADA), arquivarItem opcional |
| GET /api/notificacoes | Autenticado | Filtro opcional naoLidas=true; so as do proprio usuario |
| GET /api/notificacoes/contagem | Autenticado | { naoLidas } |
| PATCH /api/notificacoes/{id}/lida | Dono | 404 para notificacao de outro usuario |
| PATCH /api/notificacoes/lidas | Autenticado | Marca todas como lidas |
| GET /actuator/health | Publico | Saude, sem detalhes internos |

Criacoes retornam 201; exclusao e logout, 204. Erros de negocio retornam
`{ "status": 400, "mensagem": "..." }`, com 400 para dados invalidos, 401 para
autenticacao, 403 para permissao/CSRF, 404 para recurso ausente e 409 para conflito.

```json
{
  "titulo": "Material de Java",
  "descricao": "Resumo da aula",
  "conteudoId": "UUID_DO_CONTEUDO",
  "tagsIds": ["UUID_DA_TAG"],
  "anexos": [{
    "nome": "Resumo.pdf",
    "url": "https://exemplo.com/resumo.pdf",
    "tipo": "PDF",
    "tamanho": 1024
  }]
}
```

No JSON, anexos sao opcionais e representam metadados de arquivos ja hospedados em
HTTP/HTTPS. O upload real usa a rota multipart, descrita em
[docs/UPLOAD_ARQUIVOS.md](../docs/UPLOAD_ARQUIVOS.md): parte `dados` com
`titulo`, `descricao`, `conteudoId` e `tagsIds`, mais ate 5 arquivos de 25 MB
(pdf, png, jpg, jpeg, webp, mp4, doc, docx, ppt, pptx, odt, txt). Erros novos:
413 para arquivo grande demais e 503 quando o Storage falha ou nao esta configurado.
Pela rota JSON o servidor define o autor pela sessao e inicia a postagem como RASCUNHO;
pela rota multipart ela ja nasce PUBLICADA. So postagens PUBLICADA aparecem para todos:
RASCUNHO, ARQUIVADA e SUSPENSA so aparecem para o autor e para administradores; para os demais,
somem das listas e as rotas da postagem respondem 404. Ainda nao ha rota para publicar um
rascunho. As listas ainda nao sao paginadas.

As respostas de postagens tambem incluem `autorPerfil`, `disciplinaId`,
`disciplinaNome`, `conteudoTitulo` e `verificada`, para o frontend montar os
cartoes sem buscar cada relacionamento separadamente. `verificada` se refere
a postagem, nao ao professor. Nenhum email ou senha do autor e retornado.
Os filtros combinados da interface atuam sobre a lista carregada; os filtros
individuais existentes no endpoint permanecem com o mesmo contrato.

Para evitar autoatribuicao de privilegios, professores sao cadastrados por admin
e recebem peso inicial 3 (peso do voto; aluno vale 1 e admin 5). O primeiro administrador deve ser provisionado por um
responsavel no banco (usuario ativo com hash BCrypt e registro correspondente em
administrador); nao existe rota publica nem senha padrao para criar administrador.

## Interacao e moderacao

Regras completas em [docs/RELATORIO_INTERACAO.md](../docs/RELATORIO_INTERACAO.md).

- Visibilidade: postagens ARQUIVADA e SUSPENSA, e comentarios OCULTO, SUSPENSO e
  ARQUIVADO, so aparecem para o autor e para admins; para os demais a rota responde 404.
- Ranking: `scoreRelevancia = (3*m + soma(peso*nota)) / (3 + soma(peso)) + 0,5 se verificada`,
  com `m` igual a media ponderada global. `pontuacao` e a media ponderada da postagem.
  As respostas de postagem trazem tambem `totalAvaliacoes`, `totalComentarios`,
  `possuiDenuncia` e `denunciaPendente` (os dois ultimos so para autor e admin).
- Suspensao automatica: quando mais de 70% de quem viu o item o denunciou, com no minimo
  10 visualizacoes (`portal.moderacao.percentual-suspensao` e `portal.moderacao.minimo-visualizacoes`).
  Denuncias de admins e do proprio autor nao contam. Enquanto houver item suspenso, o autor
  recebe 403 ao criar outro item do mesmo tipo; arquivar o item suspenso libera.
- Notificacoes: novo comentario e nova avaliacao (para o autor), denuncia recebida (para os
  admins), denuncia resolvida, item suspenso, reativado ou arquivado.

## Testes e limites desta etapa

```powershell
.\mvnw.cmd test
```

A suite usa mocks e H2 isolado. `ApiIntegracaoTest` exercita filtros de seguranca,
login real, sessao, CSRF, permissoes, DTOs e persistencia sem transacao envolvendo
o teste, para detectar problemas de serializacao com `open-in-view=false`.
Classes `*SupabaseIT` continuam fora da execucao comum. Nao rode o cadastro permanente
para validar a API: ele grava registros reais. Veja `TESTES_INTEGRACAO.md`.

Ainda ficam para as proximas etapas: migracoes do banco existente, CI, deploy,
revogacao de sessoes ao alterar contas, paginacao e funcionalidades restantes.

Referencias da implementacao:
- [Login por formulario e sessao](https://docs.spring.io/spring-security/reference/servlet/authentication/passwords/form.html)
- [Protecao CSRF](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html)
