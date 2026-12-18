package com.example.demo.dto;

import com.example.demo.model.Notificacao;
import com.example.demo.model.TipoNotificacao;
import java.time.LocalDateTime;
import java.util.UUID;

public record NotificacaoResponse(UUID id, TipoNotificacao tipo, String mensagem, UUID postagemId, UUID comentarioId,
        UUID denunciaId, boolean lida, LocalDateTime dataCriacao) {
    public static NotificacaoResponse de(Notificacao n) {
        return new NotificacaoResponse(n.getId(), n.getTipo(), n.getMensagem(), n.getPostagemId(), n.getComentarioId(),
                n.getDenunciaId(), Boolean.TRUE.equals(n.getLida()), n.getDataCriacao());
    }
}
