package com.example.demo.dto;

import java.math.BigDecimal;
import java.util.UUID;

/** media = media ponderada (pontuacao); minhaNota e nula quando o usuario ainda nao votou. */
public record AvaliacaoResumoResponse(UUID postagemId, BigDecimal media, long totalAvaliacoes, Integer minhaNota,
        BigDecimal scoreRelevancia, boolean verificada) {}
