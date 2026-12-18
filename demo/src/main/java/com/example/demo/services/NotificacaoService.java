package com.example.demo.services;

import com.example.demo.dto.NotificacaoResponse;
import com.example.demo.exception.RecursoNaoEncontradoException;
import com.example.demo.model.Notificacao;
import com.example.demo.model.TipoNotificacao;
import com.example.demo.repository.NotificacaoRepository;
import com.example.demo.repository.UsuarioRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Notificacoes persistentes. Sao criadas na mesma transacao do evento (comentario, avaliacao,
 * denuncia...), entao so existem se o evento for gravado. Ninguem e notificado da propria acao.
 */
@Service
@Transactional
public class NotificacaoService {
    private final NotificacaoRepository repository;
    private final UsuarioRepository usuarios;

    public NotificacaoService(NotificacaoRepository repository, UsuarioRepository usuarios) {
        this.repository = repository;
        this.usuarios = usuarios;
    }

    /** Referencias: postagem, comentario e denuncia relacionados (opcionais). */
    public record Referencias(UUID postagemId, UUID comentarioId, UUID denunciaId) {
        public static Referencias postagem(UUID id) { return new Referencias(id, null, null); }
    }

    public void notificar(UUID destinatario, UUID ator, TipoNotificacao tipo, String mensagem, Referencias refs) {
        if (destinatario == null || Objects.equals(destinatario, ator)) return;
        Notificacao notificacao = new Notificacao();
        notificacao.setUsuarioId(destinatario);
        notificacao.setTipo(tipo);
        notificacao.setMensagem(mensagem);
        notificacao.setPostagemId(refs.postagemId());
        notificacao.setComentarioId(refs.comentarioId());
        notificacao.setDenunciaId(refs.denunciaId());
        notificacao.setLida(false);
        notificacao.setDataCriacao(LocalDateTime.now());
        repository.save(notificacao);
    }

    public void notificarAdministradores(UUID ator, TipoNotificacao tipo, String mensagem, Referencias refs) {
        for (UUID admin : usuarios.idsDeAdministradoresAtivos()) notificar(admin, ator, tipo, mensagem, refs);
    }

    @Transactional(readOnly = true)
    public List<NotificacaoResponse> listar(UUID usuarioId, boolean somenteNaoLidas) {
        List<Notificacao> lista = somenteNaoLidas
                ? repository.findTop50ByUsuarioIdAndLidaFalseOrderByDataCriacaoDesc(usuarioId)
                : repository.findTop50ByUsuarioIdOrderByDataCriacaoDesc(usuarioId);
        return lista.stream().map(NotificacaoResponse::de).toList();
    }

    @Transactional(readOnly = true)
    public long contarNaoLidas(UUID usuarioId) { return repository.countByUsuarioIdAndLidaFalse(usuarioId); }

    /** Notificacao de outro usuario responde 404, para nao revelar que ela existe. */
    public NotificacaoResponse marcarComoLida(UUID id, UUID usuarioId) {
        if (id == null) throw new IllegalArgumentException("O ID e obrigatorio.");
        Notificacao notificacao = repository.findById(id).filter(n -> n.getUsuarioId().equals(usuarioId))
                .orElseThrow(() -> new RecursoNaoEncontradoException("Notificacao nao encontrada."));
        notificacao.setLida(true);
        return NotificacaoResponse.de(notificacao);
    }

    public int marcarTodasComoLidas(UUID usuarioId) { return repository.marcarTodasComoLidas(usuarioId); }
}
