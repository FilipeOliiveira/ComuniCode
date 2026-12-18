package com.example.demo.repository;

import com.example.demo.model.Avaliacao;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AvaliacaoRepository extends JpaRepository<Avaliacao, UUID> {
    Optional<Avaliacao> findByPostagemIdAndUsuarioId(UUID postagemId, UUID usuarioId);

    List<Avaliacao> findByPostagemId(UUID postagemId);

    @Query("select a.postagem.id, count(a) from Avaliacao a where a.postagem.id in :ids group by a.postagem.id")
    List<Object[]> contarPorPostagem(@Param("ids") Collection<UUID> ids);

    /** [soma de peso*nota, soma de pesos] de todas as avaliacoes: base da media global do ranking. */
    @Query("select sum(a.peso * a.nota), sum(a.peso) from Avaliacao a")
    List<Object[]> somasGlobais();

    @Modifying
    @Query("delete from Avaliacao a where a.postagem.id = :postagemId")
    void apagarDaPostagem(@Param("postagemId") UUID postagemId);
}
