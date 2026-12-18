package com.example.demo.services;

import com.example.demo.dto.DenunciaRequest;
import com.example.demo.dto.DenunciaResponse;
import com.example.demo.dto.ResolucaoDenunciaRequest;
import com.example.demo.exception.ConflitoException;
import com.example.demo.exception.PermissaoNegadaException;
import com.example.demo.exception.RecursoNaoEncontradoException;
import com.example.demo.model.*;
import com.example.demo.repository.DenunciaRepository;
import com.example.demo.repository.UsuarioRepository;
import com.example.demo.services.NotificacaoService.Referencias;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Denuncias de postagens e comentarios e a fila de moderacao (so admin).
 * Cada denuncia criada ou resolvida reavalia a suspensao automatica do item (ModeracaoService).
 */
@Service
@Transactional
public class DenunciaService {
    public static final int DESCRICAO_MAXIMA = 1000;

    private final DenunciaRepository denuncias;
    private final PostagemService postagens;
    private final ComentarioService comentarios;
    private final ModeracaoService moderacao;
    private final UsuarioRepository usuarios;
    private final NotificacaoService notificacoes;

    public DenunciaService(DenunciaRepository denuncias, PostagemService postagens, ComentarioService comentarios,
                           ModeracaoService moderacao, UsuarioRepository usuarios, NotificacaoService notificacoes) {
        this.denuncias = denuncias;
        this.postagens = postagens;
        this.comentarios = comentarios;
        this.moderacao = moderacao;
        this.usuarios = usuarios;
        this.notificacoes = notificacoes;
    }

    public DenunciaResponse denunciarPostagem(UUID postagemId, UUID usuarioId, DenunciaRequest request) {
        String descricao = validar(request);
        Postagem postagem = postagens.buscarVisivel(postagemId, usuarioId);
        Usuario denunciante = Perfis.carregar(usuarios, usuarioId);
        if (postagem.getStatus() != StatusPostagem.PUBLICADA) {
            throw new IllegalArgumentException("Este material nao esta disponivel para denuncia.");
        }
        if (postagem.getCriador().getId().equals(usuarioId)) {
            throw new IllegalArgumentException("Voce nao pode denunciar o proprio material.");
        }
        if (denuncias.existsByUsuarioIdAndPostagemIdAndComentarioIsNullAndStatus(usuarioId, postagemId, StatusDenuncia.PENDENTE)) {
            throw new ConflitoException("Voce ja denunciou este material e a denuncia esta em analise.");
        }
        moderacao.registrarVisualizacao(postagemId, usuarioId);
        Denuncia denuncia = salvar(postagem, null, denunciante, request.motivo(), descricao);
        notificacoes.notificarAdministradores(usuarioId, TipoNotificacao.DENUNCIA_RECEBIDA,
                "Nova denúncia (" + rotulo(request.motivo()) + ") contra o material “" + Perfis.resumo(postagem.getTitulo(), 80) + "”.",
                new Referencias(postagem.getId(), null, denuncia.getId()));
        moderacao.reavaliar(postagem);
        return resposta(denuncia);
    }

    public DenunciaResponse denunciarComentario(UUID comentarioId, UUID usuarioId, DenunciaRequest request) {
        String descricao = validar(request);
        Comentario comentario = comentarios.buscar(comentarioId);
        Postagem postagem = postagens.buscarVisivel(comentario.getPostagem().getId(), usuarioId);
        Usuario denunciante = Perfis.carregar(usuarios, usuarioId);
        if (comentario.getStatus() != StatusComentario.ATIVO) {
            throw new IllegalArgumentException("Este comentario nao esta disponivel para denuncia.");
        }
        if (comentario.getAutor().getId().equals(usuarioId)) {
            throw new IllegalArgumentException("Voce nao pode denunciar o proprio comentario.");
        }
        if (denuncias.existsByUsuarioIdAndComentarioIdAndStatus(usuarioId, comentarioId, StatusDenuncia.PENDENTE)) {
            throw new ConflitoException("Voce ja denunciou este comentario e a denuncia esta em analise.");
        }
        moderacao.registrarVisualizacao(postagem.getId(), usuarioId);
        Denuncia denuncia = salvar(postagem, comentario, denunciante, request.motivo(), descricao);
        notificacoes.notificarAdministradores(usuarioId, TipoNotificacao.DENUNCIA_RECEBIDA,
                "Nova denúncia (" + rotulo(request.motivo()) + ") contra um comentário em “" + Perfis.resumo(postagem.getTitulo(), 80) + "”.",
                new Referencias(postagem.getId(), comentario.getId(), denuncia.getId()));
        moderacao.reavaliar(comentario);
        return resposta(denuncia);
    }

    /** Fila de moderacao; status nulo lista todas, mais recentes primeiro. */
    @Transactional(readOnly = true)
    public List<DenunciaResponse> listar(UUID usuarioId, StatusDenuncia status) {
        exigirAdmin(usuarioId);
        List<Denuncia> lista = status == null ? denuncias.findAllByOrderByDataCriacaoDesc()
                : denuncias.findByStatusOrderByDataCriacaoAsc(status);
        return lista.stream().map(this::resposta).toList();
    }

    public DenunciaResponse resolver(UUID denunciaId, UUID usuarioId, ResolucaoDenunciaRequest request) {
        Usuario admin = exigirAdmin(usuarioId);
        if (request == null || (request.status() != StatusDenuncia.ANALISADA && request.status() != StatusDenuncia.REJEITADA)) {
            throw new IllegalArgumentException("O status deve ser ANALISADA ou REJEITADA.");
        }
        boolean arquivar = Boolean.TRUE.equals(request.arquivarItem());
        if (arquivar && request.status() != StatusDenuncia.ANALISADA) {
            throw new IllegalArgumentException("So e possivel arquivar o item ao aceitar a denuncia (ANALISADA).");
        }
        if (denunciaId == null) throw new IllegalArgumentException("O ID e obrigatorio.");
        Denuncia denuncia = denuncias.findById(denunciaId)
                .orElseThrow(() -> new RecursoNaoEncontradoException("Denuncia nao encontrada."));
        if (denuncia.getStatus() != StatusDenuncia.PENDENTE) throw new ConflitoException("Esta denuncia ja foi resolvida.");
        denuncia.setStatus(request.status());
        denuncias.flush();

        Comentario comentario = denuncia.getComentario();
        Postagem postagem = denuncia.getPostagem();
        if (arquivar && comentario != null && comentario.getStatus() != StatusComentario.ARQUIVADO
                && comentario.getStatus() != StatusComentario.DELETADO) {
            comentarios.arquivar(comentario.getId(), admin.getId());
        } else if (arquivar && comentario == null && postagem.getStatus() != StatusPostagem.ARQUIVADA) {
            postagens.arquivarPostagem(postagem.getId(), admin.getId());
        } else if (comentario != null) {
            moderacao.reavaliar(comentario);
        } else {
            moderacao.reavaliar(postagem);
        }
        String alvo = comentario == null ? "o material “" + Perfis.resumo(postagem.getTitulo(), 80) + "”"
                : "um comentário em “" + Perfis.resumo(postagem.getTitulo(), 80) + "”";
        String desfecho = request.status() == StatusDenuncia.ANALISADA
                ? (arquivar ? "foi aceita e o item foi retirado." : "foi analisada e aceita.")
                : "foi analisada e rejeitada.";
        notificacoes.notificar(denuncia.getUsuario().getId(), admin.getId(), TipoNotificacao.DENUNCIA_RESOLVIDA,
                "Sua denúncia contra " + alvo + " " + desfecho,
                new Referencias(postagem.getId(), comentario == null ? null : comentario.getId(), denuncia.getId()));
        return resposta(denuncia);
    }

    private Denuncia salvar(Postagem postagem, Comentario comentario, Usuario denunciante, MotivoDenuncia motivo, String descricao) {
        Denuncia denuncia = new Denuncia();
        denuncia.setPostagem(postagem);
        denuncia.setComentario(comentario);
        denuncia.setUsuario(denunciante);
        denuncia.setMotivo(motivo);
        denuncia.setDescricao(descricao);
        denuncia.setStatus(StatusDenuncia.PENDENTE);
        denuncia.setDataCriacao(LocalDateTime.now());
        Denuncia salva = denuncias.save(denuncia);
        denuncias.flush();
        return salva;
    }

    private static String validar(DenunciaRequest request) {
        if (request == null || request.motivo() == null) throw new IllegalArgumentException("Escolha o motivo da denuncia.");
        String descricao = request.descricao() == null || request.descricao().isBlank() ? null : request.descricao().strip();
        if (request.motivo() == MotivoDenuncia.OUTRO && descricao == null) {
            throw new IllegalArgumentException("Descreva o problema quando o motivo for OUTRO.");
        }
        if (descricao != null && descricao.length() > DESCRICAO_MAXIMA) {
            throw new IllegalArgumentException("A descricao deve ter ate " + DESCRICAO_MAXIMA + " caracteres.");
        }
        return descricao;
    }

    private Usuario exigirAdmin(UUID usuarioId) {
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        if (!Perfis.admin(usuario)) throw new PermissaoNegadaException("Apenas administradores acessam a moderacao.");
        return usuario;
    }

    private static String rotulo(MotivoDenuncia motivo) {
        return switch (motivo) {
            case SPAM -> "spam";
            case OFENSIVO -> "conteúdo ofensivo";
            case PLAGIO -> "plágio";
            case OUTRO -> "outro motivo";
        };
    }

    private DenunciaResponse resposta(Denuncia d) {
        Postagem postagem = d.getPostagem();
        Comentario comentario = d.getComentario();
        ModeracaoService.Indicadores indicadores = comentario == null
                ? moderacao.indicadores(postagem) : moderacao.indicadores(comentario);
        Usuario autorItem = comentario == null ? postagem.getCriador() : comentario.getAutor();
        return new DenunciaResponse(d.getId(), comentario == null ? "POSTAGEM" : "COMENTARIO", postagem.getId(),
                postagem.getTitulo(), comentario == null ? null : comentario.getId(),
                comentario == null ? null : comentario.getTexto(),
                comentario == null ? postagem.getStatus().name() : comentario.getStatus().name(),
                autorItem.getId(), autorItem.getNome(), d.getUsuario().getNome(), d.getMotivo(), d.getDescricao(),
                d.getStatus(), d.getDataCriacao(), indicadores.visualizadores(), indicadores.denunciantes(),
                indicadores.percentual());
    }
}
