package com.example.demo.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.LocalDateTime;
import java.util.UUID;

/** Notificacao persistente; as referencias sao opcionais e apontam para o item relacionado. */
@Getter
@Setter
@Entity
public class Notificacao {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "usuario_id")
    private UUID usuarioId;

    @Enumerated(EnumType.STRING)
    private TipoNotificacao tipo;

    @Column(columnDefinition = "TEXT")
    private String mensagem;

    @Column(name = "postagem_id")
    private UUID postagemId;

    @Column(name = "comentario_id")
    private UUID comentarioId;

    @Column(name = "denuncia_id")
    private UUID denunciaId;

    private Boolean lida;
    private LocalDateTime dataCriacao;
}
