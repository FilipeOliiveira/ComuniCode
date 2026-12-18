package com.example.demo.repository;

import com.example.demo.model.Comentario;
import com.example.demo.model.StatusComentario;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface ComentarioRepository extends JpaRepository<Comentario, UUID> {
    /** Comentarios visiveis para um usuario comum: os ativos e os proprios suspensos. */
    @Query("""
            select c from Comentario c where c.postagem.id = :postagemId
            and (c.status = com.example.demo.model.StatusComentario.ATIVO
                 or (c.autor.id = :usuarioId and c.status = com.example.demo.model.StatusComentario.SUSPENSO))
            order by c.dataCriacao asc""")
    List<Comentario> visiveis(@Param("postagemId") UUID postagemId, @Param("usuarioId") UUID usuarioId);

    List<Comentario> findByPostagemIdAndStatusInOrderByDataCriacaoAsc(UUID postagemId, Collection<StatusComentario> status);

    boolean existsByAutorIdAndStatus(UUID autorId, StatusComentario status);

    @Query("select c.postagem.id, count(c) from Comentario c where c.postagem.id in :ids and c.status = :status group by c.postagem.id")
    List<Object[]> contarPorPostagem(@Param("ids") Collection<UUID> ids, @Param("status") StatusComentario status);

    @Modifying
    @Query("delete from Comentario c where c.postagem.id = :postagemId")
    void apagarDaPostagem(@Param("postagemId") UUID postagemId);
}
