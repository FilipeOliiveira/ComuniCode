package com.example.demo.model;

import jakarta.persistence.*;
import lombok.*;
import java.io.Serializable;
import java.time.LocalDateTime;
import java.util.UUID;

/** Quem ja abriu cada postagem: base do calculo de suspensao por denuncias. */
@Getter
@Setter
@Entity
public class Visualizacao {
    @EmbeddedId
    private Chave id;

    private LocalDateTime primeiraVisualizacao;
    private LocalDateTime ultimaVisualizacao;

    @Embeddable
    @Getter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Chave implements Serializable {
        @Column(name = "postagem_id")
        private UUID postagemId;
        @Column(name = "usuario_id")
        private UUID usuarioId;
    }
}
