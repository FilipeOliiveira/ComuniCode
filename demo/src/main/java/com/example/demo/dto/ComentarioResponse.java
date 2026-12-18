package com.example.demo.dto;

import com.example.demo.model.StatusComentario;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Sem e-mail do autor. As permissoes (podeEditar etc.) sao calculadas para quem pediu a lista.
 * possuiDenuncia e denunciaPendente so sao verdadeiros para o autor ou um admin.
 */
public record ComentarioResponse(UUID id, UUID postagemId, String texto, UUID autorId, String autorNome,
        String autorPerfil, StatusComentario status, LocalDateTime dataCriacao, LocalDateTime dataAtualizacao,
        boolean editado, boolean podeEditar, boolean podeExcluir, boolean podeArquivar,
        boolean possuiDenuncia, boolean denunciaPendente) {}
