package com.example.demo.controller;

import com.example.demo.dto.AvaliacaoRequest;
import com.example.demo.dto.AvaliacaoResumoResponse;
import com.example.demo.dto.VerificacaoRequest;
import com.example.demo.security.UsuarioAutenticado;
import com.example.demo.services.AvaliacaoService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/postagens/{postagemId}")
public class AvaliacaoController {
    private final AvaliacaoService service;

    public AvaliacaoController(AvaliacaoService service) { this.service = service; }

    @GetMapping("/avaliacao")
    public AvaliacaoResumoResponse resumo(@PathVariable UUID postagemId, @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.resumo(postagemId, principal.getId());
    }

    /** Cria ou substitui o voto do usuario logado (nota de 1 a 5). */
    @PutMapping("/avaliacao")
    public AvaliacaoResumoResponse avaliar(@PathVariable UUID postagemId, @RequestBody AvaliacaoRequest request,
                                           @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.avaliar(postagemId, principal.getId(), request.nota());
    }

    @DeleteMapping("/avaliacao")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remover(@PathVariable UUID postagemId, @AuthenticationPrincipal UsuarioAutenticado principal) {
        service.remover(postagemId, principal.getId());
    }

    /** Professor ou admin. */
    @PatchMapping("/verificada")
    public AvaliacaoResumoResponse verificar(@PathVariable UUID postagemId, @RequestBody VerificacaoRequest request,
                                             @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.verificar(postagemId, principal.getId(), request.verificada());
    }
}
