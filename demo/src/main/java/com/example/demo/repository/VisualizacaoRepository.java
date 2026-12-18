package com.example.demo.repository;

import com.example.demo.model.Visualizacao;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.UUID;

public interface VisualizacaoRepository extends JpaRepository<Visualizacao, Visualizacao.Chave> {
    /** Quem abriu a postagem, sem contar o autor nem administradores. */
    @Query("""
            select count(v) from Visualizacao v where v.id.postagemId = :postagemId
            and v.id.usuarioId <> :autorId and v.id.usuarioId not in (select a.id from Administrador a)""")
    long visualizadores(@Param("postagemId") UUID postagemId, @Param("autorId") UUID autorId);

    /** Para comentarios: so quem abriu a postagem depois que o comentario foi publicado. */
    @Query("""
            select count(v) from Visualizacao v where v.id.postagemId = :postagemId and v.ultimaVisualizacao >= :desde
            and v.id.usuarioId <> :autorId and v.id.usuarioId not in (select a.id from Administrador a)""")
    long visualizadoresDesde(@Param("postagemId") UUID postagemId, @Param("autorId") UUID autorId,
                             @Param("desde") LocalDateTime desde);

    @Modifying
    @Query("delete from Visualizacao v where v.id.postagemId = :postagemId")
    void apagarDaPostagem(@Param("postagemId") UUID postagemId);
}
