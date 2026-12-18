package com.example.demo.services;

import com.example.demo.dto.*;
import com.example.demo.model.*;
import com.example.demo.repository.AvaliacaoRepository;
import com.example.demo.repository.ComentarioRepository;
import com.example.demo.repository.DenunciaRepository;
import com.example.demo.repository.UsuarioRepository;
import com.example.demo.storage.ArmazenamentoArquivos;
import com.example.demo.storage.ReferenciaArmazenamento;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.util.*;

/** Converte relacionamentos lazy em DTOs antes de encerrar a transacao. */
@Service
@Transactional(readOnly = true)
public class PostagemApiService {
    private static final Logger log = LoggerFactory.getLogger(PostagemApiService.class);

    private final PostagemService service;
    private final ArmazenamentoArquivos armazenamento;
    private final UsuarioRepository usuarios;
    private final AvaliacaoRepository avaliacoes;
    private final ComentarioRepository comentarios;
    private final DenunciaRepository denuncias;
    private final ModeracaoService moderacao;

    public PostagemApiService(PostagemService service, ArmazenamentoArquivos armazenamento, UsuarioRepository usuarios,
                              AvaliacaoRepository avaliacoes, ComentarioRepository comentarios,
                              DenunciaRepository denuncias, ModeracaoService moderacao) {
        this.service = service;
        this.armazenamento = armazenamento;
        this.usuarios = usuarios;
        this.avaliacoes = avaliacoes;
        this.comentarios = comentarios;
        this.denuncias = denuncias;
        this.moderacao = moderacao;
    }

    /**
     * ordenar: "recentes" (padrao) ou "relevancia" (scoreRelevancia, depois data).
     * Arquivadas e suspensas so aparecem para o autor e para administradores.
     */
    public List<PostagemResponse> listar(UUID conteudoId, UUID autorId, UUID tagId, String ordenar, UUID usuarioId) {
        int filtros = (conteudoId == null ? 0 : 1) + (autorId == null ? 0 : 1) + (tagId == null ? 0 : 1);
        if (filtros > 1) throw new IllegalArgumentException("Informe apenas um filtro por consulta.");
        Comparator<Postagem> ordem = ordenacao(ordenar);
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        List<Postagem> postagens = conteudoId != null ? service.listarPorConteudo(conteudoId)
                : autorId != null ? service.listarPorAutor(autorId)
                : tagId != null ? service.listarPorTag(tagId) : service.listarTodas();
        List<Postagem> visiveis = postagens.stream().filter(p -> PostagemService.visivelPara(p, usuario)).sorted(ordem).toList();
        Map<UUID, PostagemResponse.Extras> extras = extras(visiveis, usuario);
        return visiveis.stream().map(p -> PostagemResponse.de(p, extras.get(p.getId()))).toList();
    }

    /** Abrir o detalhe registra a visualizacao (base da regra de suspensao). */
    @Transactional
    public PostagemResponse buscar(UUID id, UUID usuarioId) {
        Postagem postagem = service.buscarVisivel(id, usuarioId);
        moderacao.registrarVisualizacao(postagem.getId(), usuarioId);
        return resposta(postagem, usuarioId);
    }

    @Transactional
    public PostagemResponse arquivar(UUID id, UUID usuarioId) {
        return resposta(service.arquivarPostagem(id, usuarioId), usuarioId);
    }

    private static Comparator<Postagem> ordenacao(String ordenar) {
        Comparator<Postagem> recentes = Comparator.comparing(Postagem::getDataCriacao, Comparator.nullsLast(Comparator.reverseOrder()));
        if (ordenar == null || ordenar.isBlank() || ordenar.equals("recentes")) return recentes;
        if (ordenar.equals("relevancia")) {
            return Comparator.comparing((Postagem p) -> p.getScoreRelevancia() == null ? java.math.BigDecimal.ZERO : p.getScoreRelevancia(),
                    Comparator.reverseOrder()).thenComparing(recentes);
        }
        throw new IllegalArgumentException("Ordenacao invalida: use recentes ou relevancia.");
    }

    private PostagemResponse resposta(Postagem postagem, UUID usuarioId) {
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        return PostagemResponse.de(postagem, extras(List.of(postagem), usuario).get(postagem.getId()));
    }

    /** Contagens em lote (sem uma consulta por card). Sinais de denuncia so para o autor ou admin. */
    private Map<UUID, PostagemResponse.Extras> extras(List<Postagem> postagens, Usuario usuario) {
        Map<UUID, PostagemResponse.Extras> resultado = new HashMap<>();
        if (postagens.isEmpty()) return resultado;
        List<UUID> ids = postagens.stream().map(Postagem::getId).toList();
        Map<UUID, Long> votos = new HashMap<>();
        for (Object[] linha : avaliacoes.contarPorPostagem(ids)) votos.put((UUID) linha[0], (Long) linha[1]);
        Map<UUID, Long> comentados = new HashMap<>();
        for (Object[] linha : comentarios.contarPorPostagem(ids, StatusComentario.ATIVO)) comentados.put((UUID) linha[0], (Long) linha[1]);
        Set<UUID> denunciadas = new HashSet<>();
        Set<UUID> pendentes = new HashSet<>();
        for (Object[] linha : denuncias.resumoPorPostagem(ids)) {
            denunciadas.add((UUID) linha[0]);
            if (linha[1] == null && linha[2] == StatusDenuncia.PENDENTE) pendentes.add((UUID) linha[0]);
        }
        boolean admin = Perfis.admin(usuario);
        for (Postagem p : postagens) {
            boolean revelar = admin || p.getCriador().getId().equals(usuario.getId());
            resultado.put(p.getId(), new PostagemResponse.Extras(votos.getOrDefault(p.getId(), 0L),
                    comentados.getOrDefault(p.getId(), 0L), revelar && denunciadas.contains(p.getId()),
                    revelar && pendentes.contains(p.getId())));
        }
        return resultado;
    }

    @Transactional
    public PostagemResponse criar(PostagemRequest request, UUID autorId) {
        return PostagemResponse.de(service.criarPostagem(request.toEntity(), autorId, request.conteudoId(), request.tagsIds()));
    }

    @Transactional
    public PostagemResponse editar(UUID id, UUID autorId, String titulo, String descricao) {
        return resposta(service.editarPostagem(id, autorId, titulo, descricao), autorId);
    }

    /** Apaga os arquivos do Storage so depois do commit; uma falha ali nao desfaz a exclusao. */
    @Transactional
    public void excluir(UUID id, UUID autorId) {
        List<Anexo> anexos = id == null ? List.of() : service.buscarPorId(id).getAnexos();
        List<ReferenciaArmazenamento> arquivos = anexos == null ? List.of() : anexos.stream()
                .map(Anexo::getUrl).filter(ReferenciaArmazenamento::ehInterna).map(ReferenciaArmazenamento::de).toList();
        service.excluirPostagem(id, autorId);
        if (arquivos.isEmpty()) return;
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() { apagarArquivos(arquivos); }
            });
        } else {
            apagarArquivos(arquivos);
        }
    }

    private void apagarArquivos(List<ReferenciaArmazenamento> arquivos) {
        try { armazenamento.excluir(arquivos); }
        catch (RuntimeException ex) { log.error("Postagem excluida, mas os arquivos ficaram no Storage: {}", arquivos, ex); }
    }
}
