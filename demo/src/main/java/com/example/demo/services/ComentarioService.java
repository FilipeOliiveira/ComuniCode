package com.example.demo.services;

import com.example.demo.dto.ComentarioResponse;
import com.example.demo.exception.ConflitoException;
import com.example.demo.exception.PermissaoNegadaException;
import com.example.demo.exception.RecursoNaoEncontradoException;
import com.example.demo.model.*;
import com.example.demo.repository.ComentarioRepository;
import com.example.demo.repository.DenunciaRepository;
import com.example.demo.repository.UsuarioRepository;
import com.example.demo.services.NotificacaoService.Referencias;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

/**
 * Comentarios das postagens. D7: comentario com denuncia nao e excluido (so arquivado) e,
 * com denuncia PENDENTE, nao e editado. D9: quem tem comentario suspenso nao comenta ate arquiva-lo.
 */
@Service
@Transactional
public class ComentarioService {
    public static final int TAMANHO_MAXIMO = 2000;
    private static final List<StatusComentario> VISIVEIS_ADMIN = List.of(
            StatusComentario.ATIVO, StatusComentario.OCULTO, StatusComentario.SUSPENSO, StatusComentario.ARQUIVADO);

    private final ComentarioRepository comentarios;
    private final DenunciaRepository denuncias;
    private final PostagemService postagens;
    private final UsuarioRepository usuarios;
    private final NotificacaoService notificacoes;

    public ComentarioService(ComentarioRepository comentarios, DenunciaRepository denuncias, PostagemService postagens,
                             UsuarioRepository usuarios, NotificacaoService notificacoes) {
        this.comentarios = comentarios;
        this.denuncias = denuncias;
        this.postagens = postagens;
        this.usuarios = usuarios;
        this.notificacoes = notificacoes;
    }

    @Transactional(readOnly = true)
    public List<ComentarioResponse> listar(UUID postagemId, UUID usuarioId) {
        Postagem postagem = postagens.buscarVisivel(postagemId, usuarioId);
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        List<Comentario> lista = Perfis.admin(usuario)
                ? comentarios.findByPostagemIdAndStatusInOrderByDataCriacaoAsc(postagem.getId(), VISIVEIS_ADMIN)
                : comentarios.visiveis(postagem.getId(), usuarioId);
        Map<UUID, Set<StatusDenuncia>> sinais = new HashMap<>();
        if (!lista.isEmpty()) {
            for (Object[] linha : denuncias.resumoPorComentario(lista.stream().map(Comentario::getId).toList())) {
                sinais.computeIfAbsent((UUID) linha[0], id -> EnumSet.noneOf(StatusDenuncia.class)).add((StatusDenuncia) linha[1]);
            }
        }
        return lista.stream().map(c -> resposta(c, usuario, sinais.getOrDefault(c.getId(), Set.of()))).toList();
    }

    public ComentarioResponse criar(UUID postagemId, UUID usuarioId, String texto) {
        String limpo = validarTexto(texto);
        Postagem postagem = postagens.buscarVisivel(postagemId, usuarioId);
        Usuario autor = Perfis.carregar(usuarios, usuarioId);
        if (postagem.getStatus() != StatusPostagem.PUBLICADA) {
            throw new IllegalArgumentException("So e possivel comentar em materiais publicados.");
        }
        if (comentarios.existsByAutorIdAndStatus(usuarioId, StatusComentario.SUSPENSO)) {
            throw new PermissaoNegadaException("Voce tem um comentario suspenso por denuncias. Arquive-o para comentar de novo.");
        }
        Comentario comentario = new Comentario();
        comentario.setPostagem(postagem);
        comentario.setAutor(autor);
        comentario.setTexto(limpo);
        comentario.setStatus(StatusComentario.ATIVO);
        comentario.setDataCriacao(LocalDateTime.now());
        comentario.setDataAtualizacao(comentario.getDataCriacao());
        comentarios.save(comentario);
        notificacoes.notificar(postagem.getCriador().getId(), usuarioId, TipoNotificacao.NOVO_COMENTARIO,
                autor.getNome() + " comentou em “" + Perfis.resumo(postagem.getTitulo(), 80) + "”: "
                        + "“" + Perfis.resumo(limpo, 80) + "”",
                new Referencias(postagem.getId(), comentario.getId(), null));
        return resposta(comentario, autor, Set.of());
    }

    public ComentarioResponse editar(UUID comentarioId, UUID usuarioId, String texto) {
        String limpo = validarTexto(texto);
        Comentario comentario = buscar(comentarioId);
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        if (!comentario.getAutor().getId().equals(usuarioId)) {
            throw new PermissaoNegadaException("Apenas o autor pode editar o comentario.");
        }
        if (comentario.getStatus() != StatusComentario.ATIVO) {
            throw new ConflitoException("Apenas comentarios ativos podem ser editados.");
        }
        if (denuncias.existsByComentarioIdAndStatus(comentarioId, StatusDenuncia.PENDENTE)) {
            throw new ConflitoException("Este comentario tem uma denuncia em analise e nao pode ser editado. Arquive-o e escreva outro.");
        }
        comentario.setTexto(limpo);
        comentario.setDataAtualizacao(LocalDateTime.now());
        return resposta(comentario, usuario, sinais(comentarioId));
    }

    /** Exclusao logica (DELETADO) pelo autor ou admin; bloqueada se houver qualquer denuncia (D7). */
    public void excluir(UUID comentarioId, UUID usuarioId) {
        Comentario comentario = buscar(comentarioId);
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        if (!comentario.getAutor().getId().equals(usuarioId) && !Perfis.admin(usuario)) {
            throw new PermissaoNegadaException("Acesso negado: sem permissao para excluir este comentario.");
        }
        if (denuncias.existsByComentarioId(comentarioId)) {
            throw new ConflitoException("Este comentario possui denuncia e nao pode ser excluido. Arquive-o.");
        }
        comentario.setStatus(StatusComentario.DELETADO);
        comentario.setDataAtualizacao(LocalDateTime.now());
    }

    public ComentarioResponse arquivar(UUID comentarioId, UUID usuarioId) {
        Comentario comentario = buscar(comentarioId);
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        boolean autor = comentario.getAutor().getId().equals(usuarioId);
        if (!autor && !Perfis.admin(usuario)) {
            throw new PermissaoNegadaException("Acesso negado: sem permissao para arquivar este comentario.");
        }
        if (comentario.getStatus() == StatusComentario.ARQUIVADO || comentario.getStatus() == StatusComentario.DELETADO) {
            throw new ConflitoException("Este comentario ja foi retirado.");
        }
        comentario.setStatus(StatusComentario.ARQUIVADO);
        comentario.setDataAtualizacao(LocalDateTime.now());
        if (!autor) {
            notificacoes.notificar(comentario.getAutor().getId(), usuarioId, TipoNotificacao.ITEM_ARQUIVADO,
                    "Seu comentário “" + Perfis.resumo(comentario.getTexto(), 60) + "” foi arquivado pela moderação.",
                    new Referencias(comentario.getPostagem().getId(), comentario.getId(), null));
        }
        return resposta(comentario, usuario, sinais(comentarioId));
    }

    /** Admin oculta ou reexibe um comentario. */
    public ComentarioResponse alterarStatus(UUID comentarioId, UUID usuarioId, StatusComentario status) {
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        if (!Perfis.admin(usuario)) throw new PermissaoNegadaException("Apenas administradores moderam comentarios.");
        if (status != StatusComentario.ATIVO && status != StatusComentario.OCULTO) {
            throw new IllegalArgumentException("O status deve ser ATIVO ou OCULTO.");
        }
        Comentario comentario = buscar(comentarioId);
        if (comentario.getStatus() != StatusComentario.ATIVO && comentario.getStatus() != StatusComentario.OCULTO) {
            throw new ConflitoException("Apenas comentarios ativos ou ocultos podem mudar de status por aqui.");
        }
        comentario.setStatus(status);
        comentario.setDataAtualizacao(LocalDateTime.now());
        return resposta(comentario, usuario, sinais(comentarioId));
    }

    @Transactional(readOnly = true)
    public Comentario buscar(UUID comentarioId) {
        if (comentarioId == null) throw new IllegalArgumentException("O ID e obrigatorio.");
        return comentarios.findById(comentarioId)
                .orElseThrow(() -> new RecursoNaoEncontradoException("Comentario nao encontrado."));
    }

    static String validarTexto(String texto) {
        if (texto == null || texto.isBlank()) throw new IllegalArgumentException("Escreva o comentario.");
        String limpo = texto.strip();
        if (limpo.length() > TAMANHO_MAXIMO) {
            throw new IllegalArgumentException("O comentario deve ter ate " + TAMANHO_MAXIMO + " caracteres.");
        }
        return limpo;
    }

    private Set<StatusDenuncia> sinais(UUID comentarioId) {
        Set<StatusDenuncia> status = EnumSet.noneOf(StatusDenuncia.class);
        for (Object[] linha : denuncias.resumoPorComentario(List.of(comentarioId))) status.add((StatusDenuncia) linha[1]);
        return status;
    }

    private static ComentarioResponse resposta(Comentario c, Usuario leitor, Set<StatusDenuncia> denunciasDoItem) {
        boolean autor = c.getAutor().getId().equals(leitor.getId());
        boolean admin = Perfis.admin(leitor);
        boolean possuiDenuncia = !denunciasDoItem.isEmpty();
        boolean pendente = denunciasDoItem.contains(StatusDenuncia.PENDENTE);
        boolean ativo = c.getStatus() == StatusComentario.ATIVO;
        boolean retiravel = c.getStatus() != StatusComentario.ARQUIVADO && c.getStatus() != StatusComentario.DELETADO;
        boolean revelar = autor || admin;
        return new ComentarioResponse(c.getId(), c.getPostagem().getId(), c.getTexto(), c.getAutor().getId(),
                c.getAutor().getNome(), Perfis.perfil(c.getAutor()), c.getStatus(), c.getDataCriacao(), c.getDataAtualizacao(),
                c.getDataAtualizacao() != null && c.getDataCriacao() != null && c.getDataAtualizacao().isAfter(c.getDataCriacao()),
                autor && ativo && !pendente,
                (autor || admin) && retiravel && !possuiDenuncia,
                (autor || admin) && retiravel,
                revelar && possuiDenuncia, revelar && pendente);
    }
}
