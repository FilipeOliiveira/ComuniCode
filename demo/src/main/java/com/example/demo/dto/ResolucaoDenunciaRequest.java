package com.example.demo.dto;

import com.example.demo.model.StatusDenuncia;

/** status: ANALISADA ou REJEITADA. arquivarItem so vale com ANALISADA. */
public record ResolucaoDenunciaRequest(StatusDenuncia status, Boolean arquivarItem) {}
