package com.example.demo.controller;

import com.example.demo.model.*;
import com.example.demo.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Comentarios, avaliacoes/ranking, denuncias/moderacao, suspensao automatica e notificacoes,
 * de ponta a ponta pela API (sessao + CSRF), em H2. Minimo de visualizacoes reduzido para 3.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:interacao_api;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        // Mesmo pool do perfil supabase: pega codigo que pede uma segunda conexao por requisicao.
        "spring.datasource.hikari.maximum-pool-size=5",
        "spring.datasource.hikari.connection-timeout=5000",
        "portal.moderacao.minimo-visualizacoes=3"})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class InteracaoApiTest {
    private static final String SENHA = "senha-de-teste";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired PasswordEncoder encoder;
    @Autowired UsuarioRepository usuarios;
    @Autowired DisciplinaRepository disciplinas;
    @Autowired ConteudoRepository conteudos;
    @Autowired TagRepository tags;
    @Autowired PostagemRepository postagens;
    @Autowired VisualizacaoRepository visualizacoes;
    @Autowired JdbcTemplate jdbc;

    private Aluno autor;
    private Aluno leitor;
    private Professor professor;
    private Administrador admin;
    private Conteudo conteudo;
    private Tag tag;

    @BeforeEach
    void preparar() {
        autor = aluno("autor");
        leitor = aluno("leitor");
        professor = new Professor();
        professor.setRegistro(UUID.randomUUID().toString());
        professor.setPesoAvaliacao(BigDecimal.valueOf(3));
        preencher(professor, "professor");
        professor = usuarios.save(professor);
        admin = new Administrador();
        admin.setNivelAcesso("TOTAL");
        preencher(admin, "admin");
        admin = usuarios.save(admin);
        String sufixo = UUID.randomUUID().toString();
        Disciplina disciplina = new Disciplina();
        disciplina.setNome("Estruturas " + sufixo);
        disciplina.setCodigo(sufixo);
        disciplina.setCargaHoraria(60);
        disciplina.setPeriodo(2);
        disciplina = disciplinas.save(disciplina);
        conteudo = new Conteudo();
        conteudo.setTitulo("Arvores");
        conteudo.setOrdem(0);
        conteudo.setDisciplina(disciplina);
        conteudo = conteudos.save(conteudo);
        tag = new Tag();
        tag.setNome("Tag " + sufixo);
        tag = tags.save(tag);
    }

    // ---------------------------------------------------------------- comentarios

    @Test
    void deveComentarEditarExcluirModerarENotificarOAutor() throws Exception {
        MockHttpSession sAutor = login(autor), sLeitor = login(leitor), sAdmin = login(admin);
        String postagem = publicar(sAutor, "Lista de arvores");

        JsonNode comentario = json(enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor,
                "{\"texto\":\"  Muito bom, obrigado!  \"}").andExpect(status().isCreated())
                .andExpect(jsonPath("texto").value("Muito bom, obrigado!"))
                .andExpect(jsonPath("autorPerfil").value("ALUNO"))
                .andExpect(jsonPath("podeEditar").value(true))
                .andExpect(jsonPath("email").doesNotExist()));
        String id = comentario.get("id").asText();

        mvc.perform(get("/api/postagens/" + postagem + "/comentarios").session(sAutor)).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(id)).andExpect(jsonPath("$[0].podeEditar").value(false));
        mvc.perform(get("/api/postagens").session(sAutor))
                .andExpect(jsonPath("$[?(@.id == '" + postagem + "')].totalComentarios").value(1));

        // O autor da postagem recebe a notificacao; quem comentou nao.
        mvc.perform(get("/api/notificacoes/contagem").session(sAutor)).andExpect(jsonPath("naoLidas").value(1));
        mvc.perform(get("/api/notificacoes").session(sAutor))
                .andExpect(jsonPath("$[0].tipo").value("NOVO_COMENTARIO"))
                .andExpect(jsonPath("$[0].postagemId").value(postagem));
        mvc.perform(get("/api/notificacoes/contagem").session(sLeitor)).andExpect(jsonPath("naoLidas").value(0));

        enviar(patch("/api/comentarios/" + id), sLeitor, "{\"texto\":\"Editado\"}").andExpect(status().isOk())
                .andExpect(jsonPath("texto").value("Editado"));
        enviar(patch("/api/comentarios/" + id), sAutor, "{\"texto\":\"Invasao\"}").andExpect(status().isForbidden());
        enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor, "{\"texto\":\"   \"}").andExpect(status().isBadRequest());
        enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor, "{\"texto\":\"x\",\"autorId\":\"" + admin.getId() + "\"}")
                .andExpect(status().isBadRequest());
        enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor, "{\"texto\":\"" + "a".repeat(2001) + "\"}")
                .andExpect(status().isBadRequest());

        // Admin oculta: some para o aluno, continua visivel para o admin.
        enviar(patch("/api/comentarios/" + id + "/status"), sLeitor, "{\"status\":\"OCULTO\"}").andExpect(status().isForbidden());
        enviar(patch("/api/comentarios/" + id + "/status"), sAdmin, "{\"status\":\"OCULTO\"}").andExpect(status().isOk());
        mvc.perform(get("/api/postagens/" + postagem + "/comentarios").session(sLeitor)).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/postagens/" + postagem + "/comentarios").session(sAdmin)).andExpect(jsonPath("$[0].status").value("OCULTO"));
        enviar(patch("/api/comentarios/" + id + "/status"), sAdmin, "{\"status\":\"ATIVO\"}").andExpect(status().isOk());

        mvc.perform(delete("/api/comentarios/" + id).session(sLeitor).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/postagens/" + postagem + "/comentarios").session(sLeitor)).andExpect(jsonPath("$.length()").value(0));
    }

    /** Aberturas simultaneas (React StrictMode, duplo clique, duas abas) nao podem colidir na visualizacao. */
    @Test
    void aberturasSimultaneasDoMesmoMaterialNaoFalham() throws Exception {
        String postagem = publicar(login(autor), "Material concorrido");
        MockHttpSession sLeitor = login(leitor);
        int requisicoes = 8;
        java.util.concurrent.CyclicBarrier largada = new java.util.concurrent.CyclicBarrier(requisicoes);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(requisicoes);
        try {
            java.util.List<java.util.concurrent.Future<Integer>> respostas = new java.util.ArrayList<>();
            for (int i = 0; i < requisicoes; i++) {
                respostas.add(pool.submit(() -> {
                    largada.await();
                    return mvc.perform(get("/api/postagens/" + postagem).session(sLeitor)).andReturn().getResponse().getStatus();
                }));
            }
            for (java.util.concurrent.Future<Integer> resposta : respostas) assertEquals(200, resposta.get());
        } finally {
            pool.shutdownNow();
        }
        assertEquals(1, visualizacoes.findAll().stream()
                .filter(v -> v.getId().getPostagemId().toString().equals(postagem)).count());
    }

    @Test
    void naoDeveComentarEmRascunho() throws Exception {
        MockHttpSession sAutor = login(autor);
        String rascunho = criarRascunho(sAutor, "Rascunho");
        // Mesmo o autor, que enxerga o proprio rascunho, nao comenta nele: so material publicado.
        enviar(post("/api/postagens/" + rascunho + "/comentarios"), sAutor, "{\"texto\":\"Oi\"}")
                .andExpect(status().isBadRequest());
    }

    /** Rascunho e privado: so o autor e os administradores o enxergam; para os demais, nao existe. */
    @Test
    void rascunhoSoApareceParaOAutorEParaAdmin() throws Exception {
        MockHttpSession sAutor = login(autor), sLeitor = login(leitor), sProfessor = login(professor), sAdmin = login(admin);
        String rascunho = criarRascunho(sAutor, "Rascunho privado");
        String lista = "$[?(@.id == '" + rascunho + "')]";

        for (MockHttpSession outro : new MockHttpSession[] {sLeitor, sProfessor}) {
            mvc.perform(get("/api/postagens").session(outro)).andExpect(status().isOk()).andExpect(jsonPath(lista).isEmpty());
            mvc.perform(get("/api/postagens").param("autorId", autor.getId().toString()).session(outro))
                    .andExpect(jsonPath(lista).isEmpty());
            mvc.perform(get("/api/postagens/" + rascunho).session(outro)).andExpect(status().isNotFound());
            mvc.perform(get("/api/postagens/" + rascunho + "/comentarios").session(outro)).andExpect(status().isNotFound());
            mvc.perform(get("/api/postagens/" + rascunho + "/avaliacao").session(outro)).andExpect(status().isNotFound());
            enviar(post("/api/postagens/" + rascunho + "/denuncias"), outro, "{\"motivo\":\"SPAM\"}").andExpect(status().isNotFound());
        }
        for (MockHttpSession dono : new MockHttpSession[] {sAutor, sAdmin}) {
            mvc.perform(get("/api/postagens").session(dono)).andExpect(jsonPath(lista + ".status").value("RASCUNHO"));
            mvc.perform(get("/api/postagens/" + rascunho).session(dono)).andExpect(status().isOk());
        }
    }

    // ---------------------------------------------------------------- avaliacoes e ranking

    @Test
    void deveAvaliarComPesoPorPerfilRecalcularMediaEOrdenarPorRelevancia() throws Exception {
        MockHttpSession sAutor = login(autor), sLeitor = login(leitor), sProfessor = login(professor);
        String boa = publicar(sAutor, "Material bom");
        String fraca = publicar(sAutor, "Material fraco");

        enviar(put("/api/postagens/" + boa + "/avaliacao"), sLeitor, "{\"nota\":5}").andExpect(status().isOk())
                .andExpect(jsonPath("minhaNota").value(5)).andExpect(jsonPath("totalAvaliacoes").value(1));
        // (5*1 + 3*3) / (1 + 3) = 3,5
        enviar(put("/api/postagens/" + boa + "/avaliacao"), sProfessor, "{\"nota\":3}").andExpect(status().isOk())
                .andExpect(jsonPath("media").value(3.5)).andExpect(jsonPath("totalAvaliacoes").value(2));
        // Votar de novo substitui o voto: (4*1 + 3*3) / 4 = 3,25
        enviar(put("/api/postagens/" + boa + "/avaliacao"), sLeitor, "{\"nota\":4}").andExpect(status().isOk())
                .andExpect(jsonPath("media").value(3.25)).andExpect(jsonPath("totalAvaliacoes").value(2));
        enviar(put("/api/postagens/" + fraca + "/avaliacao"), sLeitor, "{\"nota\":1}").andExpect(status().isOk());

        enviar(put("/api/postagens/" + boa + "/avaliacao"), sAutor, "{\"nota\":5}").andExpect(status().isBadRequest());
        enviar(put("/api/postagens/" + boa + "/avaliacao"), sLeitor, "{\"nota\":6}").andExpect(status().isBadRequest());
        enviar(put("/api/postagens/" + boa + "/avaliacao"), sLeitor, "{\"nota\":0}").andExpect(status().isBadRequest());
        enviar(put("/api/postagens/" + boa + "/avaliacao"), sLeitor, "{\"nota\":4,\"peso\":100}").andExpect(status().isBadRequest());

        mvc.perform(get("/api/postagens").param("ordenar", "relevancia").session(sLeitor)).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(boa)).andExpect(jsonPath("$[0].totalAvaliacoes").value(2))
                .andExpect(jsonPath("$[1].id").value(fraca));
        mvc.perform(get("/api/postagens").param("ordenar", "aleatorio").session(sLeitor)).andExpect(status().isBadRequest());

        // Selo de verificado: professor ou admin.
        enviar(patch("/api/postagens/" + fraca + "/verificada"), sLeitor, "{\"verificada\":true}").andExpect(status().isForbidden());
        enviar(patch("/api/postagens/" + fraca + "/verificada"), sProfessor, "{\"verificada\":true}").andExpect(status().isOk())
                .andExpect(jsonPath("verificada").value(true));

        // Uma notificacao por voto novo (o voto substituido nao notifica de novo).
        mvc.perform(get("/api/notificacoes").param("naoLidas", "true").session(sAutor))
                .andExpect(jsonPath("$.length()").value(3)).andExpect(jsonPath("$[0].tipo").value("NOVA_AVALIACAO"));

        mvc.perform(delete("/api/postagens/" + boa + "/avaliacao").session(sLeitor).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/postagens/" + boa + "/avaliacao").session(sLeitor))
                .andExpect(jsonPath("totalAvaliacoes").value(1)).andExpect(jsonPath("minhaNota").doesNotExist());
    }

    // ---------------------------------------------------------------- denuncias, D7 e moderacao

    @Test
    void denunciaBloqueiaExclusaoEdicaoPendenteEPermiteArquivar() throws Exception {
        MockHttpSession sAutor = login(autor), sLeitor = login(leitor), sAdmin = login(admin);
        String postagem = publicar(sAutor, "Material denunciado");

        enviar(post("/api/postagens/" + postagem + "/denuncias"), sLeitor, "{\"motivo\":\"OUTRO\"}").andExpect(status().isBadRequest());
        enviar(post("/api/postagens/" + postagem + "/denuncias"), sAutor, "{\"motivo\":\"SPAM\"}").andExpect(status().isBadRequest());
        JsonNode denuncia = json(enviar(post("/api/postagens/" + postagem + "/denuncias"), sLeitor,
                "{\"motivo\":\"PLAGIO\",\"descricao\":\"Copiado do livro\"}").andExpect(status().isCreated()));
        enviar(post("/api/postagens/" + postagem + "/denuncias"), sLeitor, "{\"motivo\":\"SPAM\"}").andExpect(status().isConflict());

        // O autor ve o sinal de denuncia; outros alunos nao.
        mvc.perform(get("/api/postagens/" + postagem).session(sAutor))
                .andExpect(jsonPath("possuiDenuncia").value(true)).andExpect(jsonPath("denunciaPendente").value(true));
        mvc.perform(get("/api/postagens/" + postagem).session(sLeitor)).andExpect(jsonPath("possuiDenuncia").value(false));

        mvc.perform(delete("/api/postagens/" + postagem).session(sAutor).with(csrf())).andExpect(status().isConflict());
        enviar(patch("/api/postagens/" + postagem), sAutor, "{\"titulo\":\"Novo titulo\"}").andExpect(status().isConflict());

        // Fila de moderacao: so admin.
        mvc.perform(get("/api/denuncias").session(sLeitor)).andExpect(status().isForbidden());
        mvc.perform(get("/api/denuncias").param("status", "PENDENTE").session(sAdmin)).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.postagemId == '" + postagem + "')].alvo").value("POSTAGEM"))
                .andExpect(jsonPath("$[?(@.postagemId == '" + postagem + "')].denuncianteNome").value(leitor.getNome()))
                .andExpect(jsonPath("$[?(@.postagemId == '" + postagem + "')].motivo").value("PLAGIO"));
        mvc.perform(get("/api/notificacoes").session(sAdmin)).andExpect(jsonPath("$[0].tipo").value("DENUNCIA_RECEBIDA"));

        String id = denuncia.get("id").asText();
        enviar(patch("/api/denuncias/" + id), sAdmin, "{\"status\":\"REJEITADA\",\"arquivarItem\":true}").andExpect(status().isBadRequest());
        enviar(patch("/api/denuncias/" + id), sAdmin, "{\"status\":\"REJEITADA\"}").andExpect(status().isOk())
                .andExpect(jsonPath("status").value("REJEITADA"));
        enviar(patch("/api/denuncias/" + id), sAdmin, "{\"status\":\"ANALISADA\"}").andExpect(status().isConflict());
        mvc.perform(get("/api/notificacoes").session(sLeitor)).andExpect(jsonPath("$[0].tipo").value("DENUNCIA_RESOLVIDA"));

        // Rejeitada: editar volta a ser possivel, mas excluir continua bloqueado (o historico fica).
        enviar(patch("/api/postagens/" + postagem), sAutor, "{\"titulo\":\"Novo titulo\"}").andExpect(status().isOk());
        mvc.perform(delete("/api/postagens/" + postagem).session(sAutor).with(csrf())).andExpect(status().isConflict());

        // Arquivar: sai do acervo para os outros e segue visivel para o autor.
        mvc.perform(patch("/api/postagens/" + postagem + "/arquivar").session(sAutor).with(csrf())).andExpect(status().isOk())
                .andExpect(jsonPath("status").value("ARQUIVADA"));
        mvc.perform(get("/api/postagens").session(sLeitor))
                .andExpect(jsonPath("$[?(@.id == '" + postagem + "')]").isEmpty());
        mvc.perform(get("/api/postagens/" + postagem).session(sLeitor)).andExpect(status().isNotFound());
        mvc.perform(get("/api/postagens/" + postagem).session(sAutor)).andExpect(status().isOk());
    }

    @Test
    void adminPodeAceitarDenunciaEArquivarOItem() throws Exception {
        MockHttpSession sAutor = login(autor), sLeitor = login(leitor), sAdmin = login(admin);
        String postagem = publicar(sAutor, "Material ofensivo");
        String id = json(enviar(post("/api/postagens/" + postagem + "/denuncias"), sLeitor, "{\"motivo\":\"OFENSIVO\"}")
                .andExpect(status().isCreated())).get("id").asText();
        enviar(patch("/api/denuncias/" + id), sAdmin, "{\"status\":\"ANALISADA\",\"arquivarItem\":true}").andExpect(status().isOk());
        assertEquals(StatusPostagem.ARQUIVADA, postagens.findById(UUID.fromString(postagem)).orElseThrow().getStatus());
        mvc.perform(get("/api/notificacoes").session(sAutor)).andExpect(jsonPath("$[0].tipo").value("ITEM_ARQUIVADO"));
    }

    // ---------------------------------------------------------------- suspensao automatica (D9)

    @Test
    void deveSuspenderPostagemAcimaDe70PorCentoEReativarQuandoAdminRejeita() throws Exception {
        MockHttpSession sAutor = login(autor), sAdmin = login(admin);
        String postagem = publicar(sAutor, "Material polemico");
        MockHttpSession[] leitores = {login(aluno("b")), login(aluno("c")), login(aluno("d"))};
        for (MockHttpSession s : leitores) mvc.perform(get("/api/postagens/" + postagem).session(s)).andExpect(status().isOk());
        // Autor e admin abrindo nao entram na conta.
        mvc.perform(get("/api/postagens/" + postagem).session(sAutor)).andExpect(status().isOk());
        mvc.perform(get("/api/postagens/" + postagem).session(sAdmin)).andExpect(status().isOk());

        String[] ids = new String[3];
        for (int i = 0; i < 3; i++) {
            ids[i] = json(enviar(post("/api/postagens/" + postagem + "/denuncias"), leitores[i], "{\"motivo\":\"SPAM\"}")
                    .andExpect(status().isCreated())).get("id").asText();
            // 1/3 e 2/3 (66,7%) nao suspendem; 3/3 suspende.
            assertEquals(i < 2 ? StatusPostagem.PUBLICADA : StatusPostagem.SUSPENSA, statusDe(postagem), "apos denuncia " + (i + 1));
        }
        mvc.perform(get("/api/postagens").session(leitores[0])).andExpect(jsonPath("$[?(@.id == '" + postagem + "')]").isEmpty());
        mvc.perform(get("/api/notificacoes").session(sAutor)).andExpect(jsonPath("$[0].tipo").value("ITEM_SUSPENSO"));
        mvc.perform(get("/api/denuncias").param("status", "PENDENTE").session(sAdmin))
                .andExpect(jsonPath("$[?(@.id == '" + ids[2] + "')].visualizadores").value(3))
                .andExpect(jsonPath("$[?(@.id == '" + ids[2] + "')].denunciantes").value(3));

        // Com material suspenso o autor nao publica (403) e nao edita (409).
        enviar(post("/api/postagens"), sAutor, novaPostagem("Outro")).andExpect(status().isForbidden());
        enviar(patch("/api/postagens/" + postagem), sAutor, "{\"titulo\":\"Tentativa\"}").andExpect(status().isConflict());

        // Aceitar (ANALISADA) mantem a denuncia na conta; rejeitar uma deixa 2/3 (66,7%) e o material volta.
        enviar(patch("/api/denuncias/" + ids[2]), sAdmin, "{\"status\":\"ANALISADA\"}").andExpect(status().isOk());
        assertEquals(StatusPostagem.SUSPENSA, statusDe(postagem));
        enviar(patch("/api/denuncias/" + ids[0]), sAdmin, "{\"status\":\"REJEITADA\"}").andExpect(status().isOk());
        assertEquals(StatusPostagem.PUBLICADA, statusDe(postagem));
        mvc.perform(get("/api/notificacoes").session(sAutor)).andExpect(jsonPath("$[0].tipo").value("ITEM_REATIVADO"));
        enviar(post("/api/postagens"), sAutor, novaPostagem("Outro")).andExpect(status().isCreated());
    }

    @Test
    void autorComPostagemSuspensaVoltaAPublicarDepoisDeArquivar() throws Exception {
        MockHttpSession sAutor = login(autor);
        String postagem = publicar(sAutor, "Material suspenso");
        for (String nome : new String[]{"e", "f", "g"}) {
            enviar(post("/api/postagens/" + postagem + "/denuncias"), login(aluno(nome)), "{\"motivo\":\"SPAM\"}")
                    .andExpect(status().isCreated());
        }
        assertEquals(StatusPostagem.SUSPENSA, statusDe(postagem));
        enviar(post("/api/postagens"), sAutor, novaPostagem("Nova versao")).andExpect(status().isForbidden());
        mvc.perform(patch("/api/postagens/" + postagem + "/arquivar").session(sAutor).with(csrf())).andExpect(status().isOk());
        enviar(post("/api/postagens"), sAutor, novaPostagem("Nova versao")).andExpect(status().isCreated());
    }

    @Test
    void deveSuspenderComentarioContandoSoQuemViuDepoisDele() throws Exception {
        MockHttpSession sAutor = login(autor), sLeitor = login(leitor);
        String postagem = publicar(sAutor, "Material comentado");
        Aluno antigo = aluno("antigo");
        mvc.perform(get("/api/postagens/" + postagem).session(login(antigo))).andExpect(status().isOk());
        jdbc.update("update visualizacao set ultima_visualizacao = ? where usuario_id = ?",
                LocalDateTime.now().minusDays(1), antigo.getId());

        String comentario = json(enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor, "{\"texto\":\"Spam!\"}")
                .andExpect(status().isCreated())).get("id").asText();
        LocalDateTime criacao = jdbc.queryForObject(
                "select data_criacao from comentario where id = ?", LocalDateTime.class, UUID.fromString(comentario));
        for (String nome : new String[]{"h", "i", "j"}) {
            enviar(post("/api/comentarios/" + comentario + "/denuncias"), login(aluno(nome)), "{\"motivo\":\"SPAM\"}")
                    .andExpect(status().isCreated());
        }
        // Quem viu a postagem antes do comentario nao conta.
        assertEquals(3, visualizacoes.visualizadoresDesde(UUID.fromString(postagem), leitor.getId(), criacao));
        mvc.perform(get("/api/postagens/" + postagem + "/comentarios").session(sAutor)).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/postagens/" + postagem + "/comentarios").session(sLeitor))
                .andExpect(jsonPath("$[0].status").value("SUSPENSO")).andExpect(jsonPath("$[0].podeArquivar").value(true))
                .andExpect(jsonPath("$[0].podeExcluir").value(false));

        // Com comentario suspenso nao comenta; arquivando, volta a comentar.
        enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor, "{\"texto\":\"Nova versao\"}").andExpect(status().isForbidden());
        mvc.perform(delete("/api/comentarios/" + comentario).session(sLeitor).with(csrf())).andExpect(status().isConflict());
        mvc.perform(patch("/api/comentarios/" + comentario + "/arquivar").session(sLeitor).with(csrf())).andExpect(status().isOk());
        enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor, "{\"texto\":\"Nova versao\"}").andExpect(status().isCreated());
    }

    // ---------------------------------------------------------------- notificacoes

    @Test
    void notificacoesSaoPrivadasEPodemSerMarcadasComoLidas() throws Exception {
        MockHttpSession sAutor = login(autor), sLeitor = login(leitor);
        String postagem = publicar(sAutor, "Material notificado");
        enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor, "{\"texto\":\"Um\"}").andExpect(status().isCreated());
        enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor, "{\"texto\":\"Dois\"}").andExpect(status().isCreated());
        String id = json(mvc.perform(get("/api/notificacoes").session(sAutor)).andExpect(jsonPath("$.length()").value(2)))
                .get(0).get("id").asText();

        mvc.perform(patch("/api/notificacoes/" + id + "/lida").session(sLeitor).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(patch("/api/notificacoes/" + id + "/lida").session(sAutor).with(csrf())).andExpect(status().isOk())
                .andExpect(jsonPath("lida").value(true));
        mvc.perform(get("/api/notificacoes/contagem").session(sAutor)).andExpect(jsonPath("naoLidas").value(1));
        mvc.perform(patch("/api/notificacoes/lidas").session(sAutor).with(csrf())).andExpect(jsonPath("atualizadas").value(1));
        mvc.perform(get("/api/notificacoes").param("naoLidas", "true").session(sAutor)).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/notificacoes")).andExpect(status().isUnauthorized());
    }

    @Test
    void exclusaoDePostagemSemDenunciaApagaInteracoes() throws Exception {
        MockHttpSession sAutor = login(autor), sLeitor = login(leitor);
        String postagem = publicar(sAutor, "Material temporario");
        enviar(post("/api/postagens/" + postagem + "/comentarios"), sLeitor, "{\"texto\":\"Oi\"}").andExpect(status().isCreated());
        enviar(put("/api/postagens/" + postagem + "/avaliacao"), sLeitor, "{\"nota\":4}").andExpect(status().isOk());
        mvc.perform(delete("/api/postagens/" + postagem).session(sAutor).with(csrf())).andExpect(status().isNoContent());
        assertFalse(postagens.existsById(UUID.fromString(postagem)));
    }

    // ---------------------------------------------------------------- auxiliares

    private Aluno aluno(String nome) {
        Aluno aluno = new Aluno();
        aluno.setMatricula(UUID.randomUUID().toString());
        aluno.setSemestreAtual(3);
        preencher(aluno, nome);
        return usuarios.save(aluno);
    }

    private void preencher(Usuario usuario, String nome) {
        String unico = nome + "-" + UUID.randomUUID();
        usuario.setNome(unico);
        usuario.setEmail(unico + "@example.invalid");
        usuario.setSenhaHash(encoder.encode(SENHA));
        usuario.setAtivo(true);
        usuario.setDataCadastro(LocalDateTime.now());
    }

    private MockHttpSession login(Usuario usuario) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/auth/login").with(csrf())
                .param("email", usuario.getEmail()).param("senha", SENHA))
                .andExpect(status().isNoContent()).andReturn().getRequest().getSession(false);
    }

    private ResultActions enviar(MockHttpServletRequestBuilder requisicao, MockHttpSession session, String corpo) throws Exception {
        return mvc.perform(requisicao.session(session).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(corpo));
    }

    private JsonNode json(ResultActions resultado) throws Exception {
        return mapper.readTree(resultado.andReturn().getResponse().getContentAsString());
    }

    private String novaPostagem(String titulo) {
        return """
                {"titulo":"%s","descricao":"Texto","conteudoId":"%s","tagsIds":["%s"]}
                """.formatted(titulo, conteudo.getId(), tag.getId());
    }

    private String criarRascunho(MockHttpSession session, String titulo) throws Exception {
        return json(enviar(post("/api/postagens"), session, novaPostagem(titulo)).andExpect(status().isCreated())).get("id").asText();
    }

    /** O JSON cria rascunho; a publicacao pela interface usa upload, entao aqui o status e ajustado direto. */
    private String publicar(MockHttpSession session, String titulo) throws Exception {
        String id = criarRascunho(session, titulo);
        jdbc.update("update postagem set status = 'PUBLICADA' where id = ?", UUID.fromString(id));
        return id;
    }

    private StatusPostagem statusDe(String id) {
        return postagens.findById(UUID.fromString(id)).orElseThrow().getStatus();
    }
}
