/*
MIGRACAO 001 - INTERACAO (comentarios, avaliacoes, denuncias, notificacoes)

STATUS: APROVADA E VALIDADA (2026-12-17) num PostgreSQL 16 local, depois de
criar_banco_portal.sql, com o backend em ddl-auto=validate. AINDA NAO APLICADA
no Supabase (o projeto estava pausado). O backend da branch feature/interacao
NAO SOBE no Supabase antes desta migracao (validate falha por falta das tabelas).
Plano e decisoes: docs/PLANO_INTERACAO.md (decisoes D1 a D9).

EXECUCAO (depois de aprovada)
1. Supabase > SQL Editor > New query, como postgres.
2. Colar este arquivo inteiro e executar uma unica vez.
3. Uma segunda execucao falha de proposito (objetos ja existem).
A transacao evita aplicacao parcial. O Hibernate segue com ddl-auto=validate:
as entidades novas (Notificacao, Denuncia.comentario) so podem ir para a main
depois que esta migracao estiver aplicada no banco.

O QUE MUDA
- D1: nota de avaliacao passa a ser inteiro de 1 a 5.
- D2: um voto por usuario e postagem (o backend faz upsert).
- D3: professores existentes passam a ter peso_avaliacao = 3
      (aluno = 1 e admin = 5 sao constantes do backend).
- D7: denuncia pode apontar para um comentario; uma denuncia PENDENTE por
      usuario e alvo.
- D4: nova tabela notificacao, com RLS e sem acesso de anon/authenticated.
- D9: nova tabela visualizacao (quem ja abriu cada postagem), base do
      calculo de suspensao por denuncias (> 70% de quem viu).
      Os status SUSPENSA (postagem) e SUSPENSO (comentario) sao so valores
      novos dos enums Java: as colunas status sao VARCHAR sem CHECK.
*/

BEGIN;

-- D1 / D2 ---------------------------------------------------------------
-- A tabela avaliacao ainda nao tem API, entao nao deve haver dados que
-- violem as regras. Se houver, a migracao falha e nada e aplicado.
ALTER TABLE public.avaliacao
    ADD CONSTRAINT ck_avaliacao_nota CHECK (nota BETWEEN 1 AND 5);

CREATE UNIQUE INDEX uq_avaliacao_postagem_usuario
    ON public.avaliacao (postagem_id, usuario_id);
DROP INDEX public.idx_avaliacao_postagem; -- coberto pelo indice unico acima

-- D3 --------------------------------------------------------------------
UPDATE public.professor SET peso_avaliacao = 3 WHERE peso_avaliacao = 1;

-- D7: denuncia de comentario --------------------------------------------
-- postagem_id continua obrigatorio: para denuncia de comentario, guarda a
-- postagem a que o comentario pertence.
ALTER TABLE public.denuncia
    ADD COLUMN comentario_id UUID REFERENCES public.comentario(id) ON DELETE RESTRICT;
CREATE INDEX idx_denuncia_comentario ON public.denuncia (comentario_id);

-- Uma denuncia PENDENTE por usuario e alvo (postagem OU comentario).
CREATE UNIQUE INDEX uq_denuncia_pendente_postagem
    ON public.denuncia (usuario_id, postagem_id)
    WHERE status = 'PENDENTE' AND comentario_id IS NULL;
CREATE UNIQUE INDEX uq_denuncia_pendente_comentario
    ON public.denuncia (usuario_id, comentario_id)
    WHERE status = 'PENDENTE' AND comentario_id IS NOT NULL;

-- D9: visualizacoes -----------------------------------------------------
-- Uma linha por usuario e postagem (abriu o detalhe ou baixou um anexo).
-- Denominador da regra de suspensao.
-- ultima_visualizacao e atualizada a cada nova abertura: para um comentario,
-- conta quem abriu a postagem DEPOIS que o comentario foi publicado
-- (ultima_visualizacao >= comentario.data_criacao).
CREATE TABLE public.visualizacao (
    postagem_id UUID NOT NULL REFERENCES public.postagem(id) ON DELETE CASCADE,
    usuario_id UUID NOT NULL REFERENCES public.usuario(id) ON DELETE CASCADE,
    primeira_visualizacao TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultima_visualizacao TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (postagem_id, usuario_id),
    CHECK (ultima_visualizacao >= primeira_visualizacao)
);
CREATE INDEX idx_visualizacao_usuario ON public.visualizacao (usuario_id);
CREATE INDEX idx_visualizacao_postagem_ultima
    ON public.visualizacao (postagem_id, ultima_visualizacao);

-- D4: notificacoes ------------------------------------------------------
-- tipo recebe o nome do enum TipoNotificacao do backend:
-- NOVO_COMENTARIO, NOVA_AVALIACAO, DENUNCIA_RECEBIDA (para admins),
-- DENUNCIA_RESOLVIDA (para quem denunciou), ITEM_SUSPENSO e
-- ITEM_REATIVADO (para o autor), ITEM_ARQUIVADO (para o autor).
CREATE TABLE public.notificacao (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES public.usuario(id) ON DELETE CASCADE,
    tipo VARCHAR(255) NOT NULL CHECK (btrim(tipo) <> ''),
    mensagem TEXT NOT NULL CHECK (btrim(mensagem) <> ''),
    postagem_id UUID REFERENCES public.postagem(id) ON DELETE CASCADE,
    comentario_id UUID REFERENCES public.comentario(id) ON DELETE CASCADE,
    denuncia_id UUID REFERENCES public.denuncia(id) ON DELETE CASCADE,
    lida BOOLEAN NOT NULL DEFAULT FALSE,
    data_criacao TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_notificacao_usuario_data
    ON public.notificacao (usuario_id, data_criacao DESC);
CREATE INDEX idx_notificacao_usuario_nao_lida
    ON public.notificacao (usuario_id) WHERE NOT lida;

-- Mesma protecao das demais tabelas (ver criar_banco_portal.sql).
DO $$
DECLARE
    tabela TEXT;
    papel TEXT;
BEGIN
    FOREACH tabela IN ARRAY ARRAY['notificacao', 'visualizacao'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', tabela);
        FOREACH papel IN ARRAY ARRAY['anon', 'authenticated'] LOOP
            IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = papel) THEN
                EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', tabela, papel);
            END IF;
        END LOOP;
    END LOOP;
END;
$$;

COMMIT;
