package com.example.demo.services;

import com.example.demo.model.Administrador;
import com.example.demo.model.Aluno;
import com.example.demo.model.Professor;
import com.example.demo.repository.DenunciaRepository;
import com.example.demo.repository.VisualizacaoRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

/** Regras puras: suspensao (D9), peso do voto (D3) e formula do ranking (D5). */
class RegrasInteracaoTest {
    private final ModeracaoService moderacao = new ModeracaoService(mock(VisualizacaoRepository.class),
            mock(DenunciaRepository.class), mock(NotificacaoService.class), 0.70, 10);

    private boolean suspende(long visualizadores, long denunciantes) {
        return moderacao.deveSuspender(new ModeracaoService.Indicadores(visualizadores, denunciantes));
    }

    @Test
    void suspendeSoAcimaDe70PorCentoComMinimoDeVisualizacoes() {
        assertFalse(suspende(10, 7), "70% exatos nao suspendem");
        assertTrue(suspende(10, 8), "80% suspendem");
        assertFalse(suspende(9, 9), "abaixo do minimo de 10 visualizacoes");
        assertTrue(suspende(100, 71));
        assertFalse(suspende(100, 70));
        assertFalse(suspende(0, 0));
    }

    @Test
    void rejeitaParametrosInvalidos() {
        assertThrows(IllegalStateException.class, () -> new ModeracaoService(null, null, null, 1.0, 10));
        assertThrows(IllegalStateException.class, () -> new ModeracaoService(null, null, null, 0.7, 0));
    }

    @Test
    void pesoDoVotoSegueOPerfil() {
        Professor professor = new Professor();
        professor.setPesoAvaliacao(BigDecimal.valueOf(3));
        assertEquals(BigDecimal.ONE, AvaliacaoService.peso(new Aluno()));
        assertEquals(BigDecimal.valueOf(3), AvaliacaoService.peso(professor));
        assertEquals(BigDecimal.valueOf(3), AvaliacaoService.peso(new Professor()), "professor sem peso cadastrado usa 3");
        assertEquals(BigDecimal.valueOf(5), AvaliacaoService.peso(new Administrador()));
    }

    @Test
    void mediaBayesianaNaoDeixaUmVotoIsoladoPassarDeMuitosVotosBons() {
        BigDecimal media = BigDecimal.valueOf(4);
        // Um voto 5 de aluno.
        BigDecimal umVoto = AvaliacaoService.score(BigDecimal.valueOf(5), BigDecimal.ONE, media, false);
        // Vinte votos 4,5 de alunos.
        BigDecimal vinteVotos = AvaliacaoService.score(BigDecimal.valueOf(90), BigDecimal.valueOf(20), media, false);
        assertEquals(0, new BigDecimal("4.25").compareTo(umVoto));
        assertTrue(vinteVotos.compareTo(umVoto) > 0);
        BigDecimal verificado = AvaliacaoService.score(BigDecimal.valueOf(5), BigDecimal.ONE, media, true);
        assertEquals(0, new BigDecimal("4.75").compareTo(verificado), "selo verificado soma 0,5");
    }
}
