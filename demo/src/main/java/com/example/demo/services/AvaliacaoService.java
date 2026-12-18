package com.example.demo.services;

import com.example.demo.dto.AvaliacaoResumoResponse;
import com.example.demo.exception.PermissaoNegadaException;
import com.example.demo.model.*;
import com.example.demo.repository.AvaliacaoRepository;
import com.example.demo.repository.UsuarioRepository;
import com.example.demo.services.NotificacaoService.Referencias;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Avaliacoes (D1-D3, D8) e ranking (D5).
 * pontuacao = media ponderada das notas da postagem.
 * scoreRelevancia = (C*m + soma(peso*nota)) / (C + soma(pesos)) + bonus de verificada,
 * com C = 3 votos "ficticios" e m = media global. Sem votos, o score e so o bonus.
 */
@Service
@Transactional
public class AvaliacaoService {
    public static final int NOTA_MINIMA = 1;
    public static final int NOTA_MAXIMA = 5;
    static final BigDecimal PESO_ALUNO = BigDecimal.ONE;
    static final BigDecimal PESO_PROFESSOR = BigDecimal.valueOf(3);
    static final BigDecimal PESO_ADMIN = BigDecimal.valueOf(5);
    static final BigDecimal VOTOS_FICTICIOS = BigDecimal.valueOf(3);
    static final BigDecimal MEDIA_PADRAO = BigDecimal.valueOf(3);
    static final BigDecimal BONUS_VERIFICADA = new BigDecimal("0.5");

    private final AvaliacaoRepository avaliacoes;
    private final PostagemService postagens;
    private final UsuarioRepository usuarios;
    private final NotificacaoService notificacoes;

    public AvaliacaoService(AvaliacaoRepository avaliacoes, PostagemService postagens, UsuarioRepository usuarios,
                            NotificacaoService notificacoes) {
        this.avaliacoes = avaliacoes;
        this.postagens = postagens;
        this.usuarios = usuarios;
        this.notificacoes = notificacoes;
    }

    /** D3: aluno 1, professor 3 (peso_avaliacao do cadastro), admin 5. */
    public static BigDecimal peso(Usuario usuario) {
        Usuario real = Perfis.real(usuario);
        if (real instanceof Administrador) return PESO_ADMIN;
        if (real instanceof Professor professor) {
            BigDecimal peso = professor.getPesoAvaliacao();
            return peso == null || peso.signum() <= 0 ? PESO_PROFESSOR : peso;
        }
        return PESO_ALUNO;
    }

    /** Cria ou substitui o voto do usuario (D2). */
    public AvaliacaoResumoResponse avaliar(UUID postagemId, UUID usuarioId, Integer nota) {
        if (nota == null || nota < NOTA_MINIMA || nota > NOTA_MAXIMA) {
            throw new IllegalArgumentException("A nota deve ser um numero inteiro de 1 a 5.");
        }
        Postagem postagem = postagens.buscarVisivel(postagemId, usuarioId);
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        if (postagem.getStatus() != StatusPostagem.PUBLICADA) {
            throw new IllegalArgumentException("So e possivel avaliar materiais publicados.");
        }
        if (postagem.getCriador().getId().equals(usuarioId)) {
            throw new IllegalArgumentException("Voce nao pode avaliar o proprio material.");
        }
        Avaliacao avaliacao = avaliacoes.findByPostagemIdAndUsuarioId(postagemId, usuarioId).orElse(null);
        boolean novo = avaliacao == null;
        if (novo) {
            avaliacao = new Avaliacao();
            avaliacao.setPostagem(postagem);
            avaliacao.setUsuario(usuario);
        }
        avaliacao.setNota(nota);
        avaliacao.setPeso(peso(usuario));
        avaliacao.setDataAvaliacao(LocalDateTime.now());
        avaliacoes.save(avaliacao);
        recalcular(postagem);
        if (novo) {
            notificacoes.notificar(postagem.getCriador().getId(), usuarioId, TipoNotificacao.NOVA_AVALIACAO,
                    usuario.getNome() + " avaliou “" + Perfis.resumo(postagem.getTitulo(), 80) + "” com nota " + nota + ".",
                    Referencias.postagem(postagem.getId()));
        }
        return resumo(postagem, usuarioId);
    }

    public void remover(UUID postagemId, UUID usuarioId) {
        Postagem postagem = postagens.buscarVisivel(postagemId, usuarioId);
        avaliacoes.findByPostagemIdAndUsuarioId(postagemId, usuarioId).ifPresent(avaliacao -> {
            avaliacoes.delete(avaliacao);
            avaliacoes.flush();
            recalcular(postagem);
        });
    }

    @Transactional(readOnly = true)
    public AvaliacaoResumoResponse resumo(UUID postagemId, UUID usuarioId) {
        return resumo(postagens.buscarVisivel(postagemId, usuarioId), usuarioId);
    }

    /** D6: professor ou admin marca/desmarca o selo de verificado. */
    public AvaliacaoResumoResponse verificar(UUID postagemId, UUID usuarioId, Boolean verificada) {
        if (verificada == null) throw new IllegalArgumentException("Informe se o material e verificado.");
        Usuario usuario = Perfis.carregar(usuarios, usuarioId);
        if (!Perfis.admin(usuario) && !Perfis.professor(usuario)) {
            throw new PermissaoNegadaException("Apenas professores e administradores verificam materiais.");
        }
        Postagem postagem = postagens.buscarVisivel(postagemId, usuarioId);
        postagem.setVerificada(verificada);
        recalcular(postagem);
        return resumo(postagem, usuarioId);
    }

    /** Atualiza pontuacao e scoreRelevancia da postagem na mesma transacao do voto. */
    public void recalcular(Postagem postagem) {
        List<Avaliacao> votos = avaliacoes.findByPostagemId(postagem.getId());
        BigDecimal somaPesos = BigDecimal.ZERO;
        BigDecimal somaPonderada = BigDecimal.ZERO;
        for (Avaliacao voto : votos) {
            somaPesos = somaPesos.add(voto.getPeso());
            somaPonderada = somaPonderada.add(voto.getPeso().multiply(BigDecimal.valueOf(voto.getNota())));
        }
        BigDecimal bonus = Boolean.TRUE.equals(postagem.getVerificada()) ? BONUS_VERIFICADA : BigDecimal.ZERO;
        if (votos.isEmpty()) {
            postagem.setPontuacao(BigDecimal.ZERO.setScale(6));
            postagem.setScoreRelevancia(bonus.setScale(6, RoundingMode.HALF_UP));
            return;
        }
        postagem.setPontuacao(somaPonderada.divide(somaPesos, 6, RoundingMode.HALF_UP));
        postagem.setScoreRelevancia(score(somaPonderada, somaPesos, mediaGlobal(), Boolean.TRUE.equals(postagem.getVerificada())));
    }

    /** Media bayesiana: com poucos votos o score fica perto da media global. */
    public static BigDecimal score(BigDecimal somaPonderada, BigDecimal somaPesos, BigDecimal mediaGlobal, boolean verificada) {
        BigDecimal base = VOTOS_FICTICIOS.multiply(mediaGlobal).add(somaPonderada)
                .divide(VOTOS_FICTICIOS.add(somaPesos), 6, RoundingMode.HALF_UP);
        return verificada ? base.add(BONUS_VERIFICADA) : base;
    }

    private BigDecimal mediaGlobal() {
        List<Object[]> somas = avaliacoes.somasGlobais();
        if (somas.isEmpty() || somas.getFirst()[1] == null) return MEDIA_PADRAO;
        BigDecimal ponderada = new BigDecimal(somas.getFirst()[0].toString());
        BigDecimal pesos = new BigDecimal(somas.getFirst()[1].toString());
        return pesos.signum() == 0 ? MEDIA_PADRAO : ponderada.divide(pesos, 6, RoundingMode.HALF_UP);
    }

    private AvaliacaoResumoResponse resumo(Postagem postagem, UUID usuarioId) {
        Integer minha = avaliacoes.findByPostagemIdAndUsuarioId(postagem.getId(), usuarioId).map(Avaliacao::getNota).orElse(null);
        return new AvaliacaoResumoResponse(postagem.getId(),
                postagem.getPontuacao() == null ? BigDecimal.ZERO : postagem.getPontuacao(),
                avaliacoes.findByPostagemId(postagem.getId()).size(), minha,
                postagem.getScoreRelevancia() == null ? BigDecimal.ZERO : postagem.getScoreRelevancia(),
                Boolean.TRUE.equals(postagem.getVerificada()));
    }
}
