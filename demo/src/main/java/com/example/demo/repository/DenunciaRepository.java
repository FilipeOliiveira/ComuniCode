package com.example.demo.repository;

import com.example.demo.model.Denuncia;
import com.example.demo.model.StatusDenuncia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface DenunciaRepository extends JpaRepository<Denuncia, UUID> {
    /** Qualquer denuncia ligada a postagem (inclusive de comentarios dela): o banco impede apagar. */
    boolean existsByPostagemId(UUID postagemId);

    boolean existsByPostagemIdAndComentarioIsNullAndStatus(UUID postagemId, StatusDenuncia status);

    boolean existsByComentarioId(UUID comentarioId);

    boolean existsByComentarioIdAndStatus(UUID comentarioId, StatusDenuncia status);

    boolean existsByUsuarioIdAndPostagemIdAndComentarioIsNullAndStatus(UUID usuarioId, UUID postagemId, StatusDenuncia status);

    boolean existsByUsuarioIdAndComentarioIdAndStatus(UUID usuarioId, UUID comentarioId, StatusDenuncia status);

    List<Denuncia> findByStatusOrderByDataCriacaoAsc(StatusDenuncia status);

    List<Denuncia> findAllByOrderByDataCriacaoDesc();

    /** [postagemId, comentarioId (ou nulo), status] das denuncias das postagens informadas. */
    @Query("select d.postagem.id, c.id, d.status from Denuncia d left join d.comentario c where d.postagem.id in :ids")
    List<Object[]> resumoPorPostagem(@Param("ids") Collection<UUID> ids);

    /** [comentarioId, status] das denuncias dos comentarios informados. */
    @Query("select d.comentario.id, d.status from Denuncia d where d.comentario.id in :ids")
    List<Object[]> resumoPorComentario(@Param("ids") Collection<UUID> ids);

    /** Usuarios distintos que denunciaram a postagem, sem contar o autor nem administradores. */
    @Query("""
            select count(distinct d.usuario.id) from Denuncia d
            where d.postagem.id = :postagemId and d.comentario is null and d.status in :status
            and d.usuario.id <> :autorId and d.usuario.id not in (select a.id from Administrador a)""")
    long denunciantesDaPostagem(@Param("postagemId") UUID postagemId, @Param("autorId") UUID autorId,
                                @Param("status") Collection<StatusDenuncia> status);

    @Query("""
            select count(distinct d.usuario.id) from Denuncia d
            where d.comentario.id = :comentarioId and d.status in :status
            and d.usuario.id <> :autorId and d.usuario.id not in (select a.id from Administrador a)""")
    long denunciantesDoComentario(@Param("comentarioId") UUID comentarioId, @Param("autorId") UUID autorId,
                                  @Param("status") Collection<StatusDenuncia> status);
}
