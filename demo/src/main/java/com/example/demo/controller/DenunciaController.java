package com.example.demo.controller;

import com.example.demo.dto.DenunciaRequest;
import com.example.demo.dto.DenunciaResponse;
import com.example.demo.dto.ResolucaoDenunciaRequest;
import com.example.demo.model.StatusDenuncia;
import com.example.demo.security.UsuarioAutenticado;
import com.example.demo.services.DenunciaService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class DenunciaController {
    private final DenunciaService service;

    public DenunciaController(DenunciaService service) { this.service = service; }

    @PostMapping("/postagens/{postagemId}/denuncias")
    @ResponseStatus(HttpStatus.CREATED)
    public DenunciaResponse denunciar(@PathVariable UUID postagemId, @RequestBody DenunciaRequest request,
                                      @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.denunciarPostagem(postagemId, principal.getId(), request);
    }

    /** Admin. Sem status lista todas. */
    @GetMapping("/denuncias")
    public List<DenunciaResponse> listar(@RequestParam(required = false) StatusDenuncia status,
                                         @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.listar(principal.getId(), status);
    }

    /** Admin: { status: ANALISADA|REJEITADA, arquivarItem }. */
    @PatchMapping("/denuncias/{id}")
    public DenunciaResponse resolver(@PathVariable UUID id, @RequestBody ResolucaoDenunciaRequest request,
                                     @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.resolver(id, principal.getId(), request);
    }
}
