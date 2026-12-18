package com.example.demo.repository;

import com.example.demo.model.Notificacao;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface NotificacaoRepository extends JpaRepository<Notificacao, UUID> {
    List<Notificacao> findTop50ByUsuarioIdOrderByDataCriacaoDesc(UUID usuarioId);

    List<Notificacao> findTop50ByUsuarioIdAndLidaFalseOrderByDataCriacaoDesc(UUID usuarioId);

    long countByUsuarioIdAndLidaFalse(UUID usuarioId);

    @Modifying
    @Query("update Notificacao n set n.lida = true where n.usuarioId = :usuarioId and n.lida = false")
    int marcarTodasComoLidas(@Param("usuarioId") UUID usuarioId);

    @Modifying
    @Query("delete from Notificacao n where n.postagemId = :postagemId")
    void apagarDaPostagem(@Param("postagemId") UUID postagemId);
}
