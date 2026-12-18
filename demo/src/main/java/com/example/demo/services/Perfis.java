package com.example.demo.services;

import com.example.demo.exception.RecursoNaoEncontradoException;
import com.example.demo.model.Administrador;
import com.example.demo.model.Professor;
import com.example.demo.model.Usuario;
import com.example.demo.repository.UsuarioRepository;
import com.example.demo.security.UsuarioAutenticado;
import org.hibernate.Hibernate;

import java.util.UUID;

/** Regras de perfil compartilhadas pelos services de interacao. */
public final class Perfis {
    private Perfis() {}

    /** Relacionamentos lazy podem trazer um proxy de Usuario: o instanceof precisa da entidade real. */
    public static Usuario real(Usuario usuario) { return (Usuario) Hibernate.unproxy(usuario); }

    public static boolean admin(Usuario usuario) { return real(usuario) instanceof Administrador; }

    public static boolean professor(Usuario usuario) { return real(usuario) instanceof Professor; }

    public static String perfil(Usuario usuario) { return UsuarioAutenticado.perfil(real(usuario)); }

    public static Usuario carregar(UsuarioRepository repository, UUID id) {
        if (id == null) throw new IllegalArgumentException("O ID e obrigatorio.");
        return repository.findById(id).map(Perfis::real)
                .orElseThrow(() -> new RecursoNaoEncontradoException("Usuario nao encontrado."));
    }

    /** Titulos e textos citados em mensagens ficam curtos. */
    public static String resumo(String texto, int limite) {
        if (texto == null) return "";
        String limpo = texto.strip().replaceAll("\\s+", " ");
        return limpo.length() <= limite ? limpo : limpo.substring(0, limite - 1) + "…";
    }
}
