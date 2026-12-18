package com.example.demo.model;

/**
 * ATIVO: visivel. OCULTO: escondido pelo admin. DELETADO: exclusao logica pelo autor ou admin.
 * ARQUIVADO: retirado pelo autor (ou pela moderacao). SUSPENSO: retirado automaticamente por denuncias.
 */
public enum StatusComentario { ATIVO, OCULTO, DELETADO, ARQUIVADO, SUSPENSO }
