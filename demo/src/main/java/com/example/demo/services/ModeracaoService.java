package com.example.demo.services;

import com.example.demo.model.*;
import com.example.demo.repository.DenunciaRepository;
import com.example.demo.repository.VisualizacaoRepository;
import com.example.demo.services.NotificacaoService.Referencias;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Regra de suspensao automatica (D9): um item e suspenso quando mais de 70% de quem o viu
 * o denunciou, com pelo menos 10 visualizacoes. Autor e administradores ficam fora das contas,
 * e denuncias REJEITADAS nao contam. Os dois limites vem do application.properties.
 */
@Service
@Transactional
public class ModeracaoService {
    static final List<StatusDenuncia> DENUNCIAS_VALIDAS = List.of(StatusDenuncia.PENDENTE, StatusDenuncia.ANALISADA);

    private final VisualizacaoRepository visualizacoes;
    private final DenunciaRepository denuncias;
    private final NotificacaoService notificacoes;
    private final double percentualSuspensao;
    private final long minimoVisualizacoes;

    public ModeracaoService(VisualizacaoRepository visualizacoes, DenunciaRepository denuncias, NotificacaoService notificacoes,
                            @Value("${portal.moderacao.percentual-suspensao:0.70}") double percentualSuspensao,
                            @Value("${portal.moderacao.minimo-visualizacoes:10}") long minimoVisualizacoes) {
        if (percentualSuspensao <= 0 || percentualSuspensao >= 1) throw new IllegalStateException("percentual-suspensao deve estar entre 0 e 1.");
        if (minimoVisualizacoes < 1) throw new IllegalStateException("minimo-visualizacoes deve ser positivo.");
        this.visualizacoes = visualizacoes;
        this.denuncias = denuncias;
        this.notificacoes = notificacoes;
        this.percentualSuspensao = percentualSuspensao;
        this.minimoVisualizacoes = minimoVisualizacoes;
    }

    public record Indicadores(long visualizadores, long denunciantes) {
        public double percentual() { return visualizadores == 0 ? 0 : (double) denunciantes / visualizadores; }
    }

    /**
     * Cria a visualizacao na primeira vez; depois so atualiza a data da ultima. Buscar e depois
     * inserir falhava com chave duplicada quando o mesmo usuario abria o material duas vezes ao
     * mesmo tempo (o React StrictMode faz isso em desenvolvimento); por isso a insercao ignora
     * conflito e a atualizacao so avanca a data. Tudo na mesma transacao e conexao de quem chamou.
     */
    public void registrarVisualizacao(UUID postagemId, UUID usuarioId) {
        LocalDateTime agora = LocalDateTime.now();
        visualizacoes.inserirSeAusente(postagemId, usuarioId, agora);
        visualizacoes.avancarUltima(postagemId, usuarioId, agora);
    }

    @Transactional(readOnly = true)
    public Indicadores indicadores(Postagem postagem) {
        UUID autor = postagem.getCriador().getId();
        return new Indicadores(visualizacoes.visualizadores(postagem.getId(), autor),
                denuncias.denunciantesDaPostagem(postagem.getId(), autor, DENUNCIAS_VALIDAS));
    }

    @Transactional(readOnly = true)
    public Indicadores indicadores(Comentario comentario) {
        UUID autor = comentario.getAutor().getId();
        return new Indicadores(
                visualizacoes.visualizadoresDesde(comentario.getPostagem().getId(), autor, comentario.getDataCriacao()),
                denuncias.denunciantesDoComentario(comentario.getId(), autor, DENUNCIAS_VALIDAS));
    }

    public boolean deveSuspender(Indicadores indicadores) {
        return indicadores.visualizadores() >= minimoVisualizacoes && indicadores.percentual() > percentualSuspensao;
    }

    /** Suspende ou reativa a postagem conforme a regra. Postagens arquivadas ou rascunhos nao mudam. */
    public void reavaliar(Postagem postagem) {
        boolean suspender = deveSuspender(indicadores(postagem));
        UUID autor = postagem.getCriador().getId();
        Referencias refs = Referencias.postagem(postagem.getId());
        String titulo = Perfis.resumo(postagem.getTitulo(), 80);
        if (suspender && postagem.getStatus() == StatusPostagem.PUBLICADA) {
            postagem.setStatus(StatusPostagem.SUSPENSA);
            notificacoes.notificar(autor, null, TipoNotificacao.ITEM_SUSPENSO,
                    "Seu material “" + titulo + "” foi suspenso por denúncias. Arquive-o para voltar a publicar.", refs);
            notificacoes.notificarAdministradores(null, TipoNotificacao.ITEM_SUSPENSO,
                    "O material “" + titulo + "” foi suspenso automaticamente por denúncias.", refs);
        } else if (!suspender && postagem.getStatus() == StatusPostagem.SUSPENSA) {
            postagem.setStatus(StatusPostagem.PUBLICADA);
            notificacoes.notificar(autor, null, TipoNotificacao.ITEM_REATIVADO,
                    "Seu material “" + titulo + "” voltou ao acervo após a revisão das denúncias.", refs);
        }
    }

    public void reavaliar(Comentario comentario) {
        boolean suspender = deveSuspender(indicadores(comentario));
        UUID autor = comentario.getAutor().getId();
        Referencias refs = new Referencias(comentario.getPostagem().getId(), comentario.getId(), null);
        String trecho = Perfis.resumo(comentario.getTexto(), 60);
        if (suspender && comentario.getStatus() == StatusComentario.ATIVO) {
            comentario.setStatus(StatusComentario.SUSPENSO);
            notificacoes.notificar(autor, null, TipoNotificacao.ITEM_SUSPENSO,
                    "Seu comentário “" + trecho + "” foi suspenso por denúncias. Arquive-o para voltar a comentar.", refs);
            notificacoes.notificarAdministradores(null, TipoNotificacao.ITEM_SUSPENSO,
                    "O comentário “" + trecho + "” foi suspenso automaticamente por denúncias.", refs);
        } else if (!suspender && comentario.getStatus() == StatusComentario.SUSPENSO) {
            comentario.setStatus(StatusComentario.ATIVO);
            notificacoes.notificar(autor, null, TipoNotificacao.ITEM_REATIVADO,
                    "Seu comentário “" + trecho + "” voltou a aparecer após a revisão das denúncias.", refs);
        }
    }
}
