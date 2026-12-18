package com.example.demo.dto;

import com.example.demo.model.Postagem;
import com.example.demo.model.StatusPostagem;
import com.example.demo.security.UsuarioAutenticado;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * pontuacao = media ponderada das notas; scoreRelevancia = ordem do ranking.
 * possuiDenuncia/denunciaPendente so aparecem como verdadeiros para o autor ou um admin.
 */
public record PostagemResponse(UUID id, String titulo, String descricao, UUID autorId, String autorNome,
        UUID conteudoId, StatusPostagem status, LocalDateTime dataCriacao, LocalDateTime dataAtualizacao,
        List<TagResponse> tags, List<AnexoResponse> anexos,
        String autorPerfil, UUID disciplinaId, String disciplinaNome, String conteudoTitulo, boolean verificada,
        BigDecimal pontuacao, BigDecimal scoreRelevancia, long totalAvaliacoes, long totalComentarios,
        boolean possuiDenuncia, boolean denunciaPendente) {

    /** Contagens e sinais de denuncia calculados fora da entidade. */
    public record Extras(long totalAvaliacoes, long totalComentarios, boolean possuiDenuncia, boolean denunciaPendente) {
        public static final Extras VAZIO = new Extras(0, 0, false, false);
    }

    public static PostagemResponse de(Postagem postagem) { return de(postagem, Extras.VAZIO); }

    public static PostagemResponse de(Postagem postagem, Extras extras) {
        return new PostagemResponse(postagem.getId(), postagem.getTitulo(), postagem.getDescricao(),
                postagem.getCriador().getId(), postagem.getCriador().getNome(), postagem.getConteudo().getId(),
                postagem.getStatus(), postagem.getDataCriacao(), postagem.getDataAtualizacao(),
                postagem.getTags() == null ? List.of() : postagem.getTags().stream().map(TagResponse::de).toList(),
                postagem.getAnexos() == null ? List.of() : postagem.getAnexos().stream().map(AnexoResponse::de).toList(),
                UsuarioAutenticado.perfil(postagem.getCriador()), postagem.getConteudo().getDisciplina().getId(),
                postagem.getConteudo().getDisciplina().getNome(), postagem.getConteudo().getTitulo(),
                Boolean.TRUE.equals(postagem.getVerificada()),
                postagem.getPontuacao() == null ? BigDecimal.ZERO : postagem.getPontuacao(),
                postagem.getScoreRelevancia() == null ? BigDecimal.ZERO : postagem.getScoreRelevancia(),
                extras.totalAvaliacoes(), extras.totalComentarios(), extras.possuiDenuncia(), extras.denunciaPendente());
    }
}
