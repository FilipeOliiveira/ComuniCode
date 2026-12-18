package com.example.demo.services;

import com.example.demo.exception.RecursoNaoEncontradoException;
import com.example.demo.model.Anexo;
import com.example.demo.model.TipoAnexo;
import com.example.demo.repository.AnexoRepository;
import com.example.demo.storage.ArmazenamentoArquivos;
import com.example.demo.storage.ReferenciaArmazenamento;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.Duration;
import java.util.UUID;

/** Acesso aos arquivos hospedados pelo portal, sempre por link temporario. */
@Service
public class AnexoService {
    public static final Duration VALIDADE_LINK = Duration.ofSeconds(60);

    private final AnexoRepository anexos;
    private final ArmazenamentoArquivos armazenamento;
    private final PostagemService postagens;
    private final ModeracaoService moderacao;

    public AnexoService(AnexoRepository anexos, ArmazenamentoArquivos armazenamento, PostagemService postagens,
                        ModeracaoService moderacao) {
        this.anexos = anexos;
        this.armazenamento = armazenamento;
        this.postagens = postagens;
        this.moderacao = moderacao;
    }

    /** Baixar um anexo tambem conta como visualizacao da postagem; suspensos/arquivados so para autor e admin. */
    @Transactional
    public URI linkTemporario(UUID idAnexo, UUID usuarioId) {
        if (idAnexo == null) throw new IllegalArgumentException("O ID e obrigatorio.");
        Anexo anexo = anexos.findById(idAnexo)
                .orElseThrow(() -> new RecursoNaoEncontradoException("Anexo nao encontrado."));
        UUID postagemId = anexo.getPostagem().getId();
        postagens.buscarVisivel(postagemId, usuarioId);
        moderacao.registrarVisualizacao(postagemId, usuarioId);
        if (!ReferenciaArmazenamento.ehInterna(anexo.getUrl())) {
            throw new RecursoNaoEncontradoException("Este anexo nao esta hospedado no portal.");
        }
        // PDF, imagem e video abrem no navegador; documentos sao baixados com o nome original.
        String nomeDownload = anexo.getTipo() == TipoAnexo.DOCUMENTO ? anexo.getNome() : null;
        return armazenamento.linkTemporario(ReferenciaArmazenamento.de(anexo.getUrl()), VALIDADE_LINK, nomeDownload);
    }
}
