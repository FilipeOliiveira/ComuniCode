package com.example.demo.controller;

import com.example.demo.dto.*;
import com.example.demo.security.UsuarioAutenticado;
import com.example.demo.services.ComentarioService;
import com.example.demo.services.DenunciaService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class ComentarioController {
    private final ComentarioService service;
    private final DenunciaService denuncias;

    public ComentarioController(ComentarioService service, DenunciaService denuncias) {
        this.service = service;
        this.denuncias = denuncias;
    }

    @GetMapping("/postagens/{postagemId}/comentarios")
    public List<ComentarioResponse> listar(@PathVariable UUID postagemId, @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.listar(postagemId, principal.getId());
    }

    @PostMapping("/postagens/{postagemId}/comentarios")
    @ResponseStatus(HttpStatus.CREATED)
    public ComentarioResponse criar(@PathVariable UUID postagemId, @RequestBody ComentarioRequest request,
                                    @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.criar(postagemId, principal.getId(), request.texto());
    }

    @PatchMapping("/comentarios/{id}")
    public ComentarioResponse editar(@PathVariable UUID id, @RequestBody ComentarioRequest request,
                                     @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.editar(id, principal.getId(), request.texto());
    }

    @DeleteMapping("/comentarios/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void excluir(@PathVariable UUID id, @AuthenticationPrincipal UsuarioAutenticado principal) {
        service.excluir(id, principal.getId());
    }

    @PatchMapping("/comentarios/{id}/arquivar")
    public ComentarioResponse arquivar(@PathVariable UUID id, @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.arquivar(id, principal.getId());
    }

    /** Admin: ATIVO ou OCULTO. */
    @PatchMapping("/comentarios/{id}/status")
    public ComentarioResponse status(@PathVariable UUID id, @RequestBody StatusComentarioRequest request,
                                     @AuthenticationPrincipal UsuarioAutenticado principal) {
        return service.alterarStatus(id, principal.getId(), request.status());
    }

    @PostMapping("/comentarios/{id}/denuncias")
    @ResponseStatus(HttpStatus.CREATED)
    public DenunciaResponse denunciar(@PathVariable UUID id, @RequestBody DenunciaRequest request,
                                      @AuthenticationPrincipal UsuarioAutenticado principal) {
        return denuncias.denunciarComentario(id, principal.getId(), request);
    }
}
