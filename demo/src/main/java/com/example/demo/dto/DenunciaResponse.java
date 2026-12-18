package com.example.demo.dto;

import com.example.demo.model.MotivoDenuncia;
import com.example.demo.model.StatusDenuncia;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Visao da fila de moderacao (so admin). alvo: POSTAGEM ou COMENTARIO.
 * visualizadores/denunciantes/percentual mostram a situacao atual da regra de suspensao.
 */
public record DenunciaResponse(UUID id, String alvo, UUID postagemId, String postagemTitulo, UUID comentarioId,
        String comentarioTexto, String itemStatus, UUID autorItemId, String autorItemNome, String denuncianteNome,
        MotivoDenuncia motivo, String descricao, StatusDenuncia status, LocalDateTime dataCriacao,
        long visualizadores, long denunciantes, double percentual) {}
