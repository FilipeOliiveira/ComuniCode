package com.example.demo.controller;

import com.example.demo.dto.NotificacaoResponse;
import com.example.demo.security.UsuarioAutenticado;
import com.example.demo.services.NotificacaoService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Sempre as notificacoes do usuario logado; nao ha como consultar as de outra pessoa. */
@RestController
@RequestMapping("/api/notificacoes")
public class NotificacaoController {
    private final NotificacaoService service;

    public NotificacaoController(NotificacaoService service) { this.service = service; }

    @GetMapping
    public List<NotificacaoResponse> listar(@RequestParam(defaultValue = "false") boolean naoLidas,
                                            @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.listar(principal.getId(), naoLidas);
    }

    @GetMapping("/contagem")
    public Map<String, Long> contagem(@AuthenticationPrincipal UsuarioAutenticado principal) {
        return Map.of("naoLidas", service.contarNaoLidas(principal.getId()));
    }

    @PatchMapping("/{id}/lida")
    public NotificacaoResponse marcarComoLida(@PathVariable UUID id, @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.marcarComoLida(id, principal.getId());
    }

    @PatchMapping("/lidas")
    public Map<String, Integer> marcarTodas(@AuthenticationPrincipal UsuarioAutenticado principal) {
        return Map.of("atualizadas", service.marcarTodasComoLidas(principal.getId()));
    }
}
