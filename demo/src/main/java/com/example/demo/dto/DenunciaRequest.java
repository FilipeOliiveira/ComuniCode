package com.example.demo.dto;

import com.example.demo.model.MotivoDenuncia;

public record DenunciaRequest(MotivoDenuncia motivo, String descricao) {}
