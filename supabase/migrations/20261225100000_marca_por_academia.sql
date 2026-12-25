-- Marca por academia nas páginas públicas: contato (WhatsApp) e endereço, além de nome/logo/cor
-- que já existiam (20261218140000). Idempotente: pode ser aplicada mais de uma vez.
-- A validação forte (URL https sem credenciais, cor #rrggbb) também vive no servidor
-- (src/lib/marca-academia.ts); aqui o banco recusa o que claramente não serve.

ALTER TABLE public.academias ADD COLUMN IF NOT EXISTS whatsapp TEXT;
ALTER TABLE public.academias ADD COLUMN IF NOT EXISTS endereco TEXT;

ALTER TABLE public.academias DROP CONSTRAINT IF EXISTS academias_whatsapp_chk;
ALTER TABLE public.academias ADD CONSTRAINT academias_whatsapp_chk
  CHECK (whatsapp IS NULL OR whatsapp ~ '^[0-9]{10,15}$');

ALTER TABLE public.academias DROP CONSTRAINT IF EXISTS academias_endereco_chk;
ALTER TABLE public.academias ADD CONSTRAINT academias_endereco_chk
  CHECK (endereco IS NULL OR length(btrim(endereco)) BETWEEN 3 AND 200);

-- Logo: aperta a regra antiga ('https://' ou '/') para recusar '//outro-dominio', espaços e aspas.
-- Logo antiga fora da regra nova vira NULL (senão uma linha derruba a migration inteira).
UPDATE public.academias SET logo_url = NULL
WHERE logo_url IS NOT NULL AND NOT (
  length(logo_url) <= 500
  AND logo_url !~ '[[:space:]<>"''\\]'
  AND (
    (logo_url ~ '^https://[^/]+\.[^/]+/' AND logo_url !~ '^https://[^/]*@'
     AND logo_url !~ '^https://[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+'
     AND logo_url !~ '^https://[^/]*\.(local|internal|lan|home|corp)(/|$)')
    OR logo_url ~ '^/[^/].*\.(png|jpe?g|webp|gif|svg)(\?[^[:space:]]*)?$'
  )
);

ALTER TABLE public.academias DROP CONSTRAINT IF EXISTS academias_logo_url_chk;
ALTER TABLE public.academias ADD CONSTRAINT academias_logo_url_chk
  CHECK (
    logo_url IS NULL
    OR (
      length(logo_url) <= 500
      AND logo_url !~ '[[:space:]<>"''\\]'
      AND (
        (logo_url ~ '^https://[^/]+\.[^/]+/' AND logo_url !~ '^https://[^/]*@'
         AND logo_url !~ '^https://[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+'
         AND logo_url !~ '^https://[^/]*\.(local|internal|lan|home|corp)(/|$)')
        OR logo_url ~ '^/[^/].*\.(png|jpe?g|webp|gif|svg)(\?[^[:space:]]*)?$'
      )
    )
  );

-- Default privileges do Supabase concedem ALL a anon/authenticated em tabela nova (inclusive
-- TRUNCATE, que RLS não cobre — achado do ensaio de 2026-12-24 em saas_eventos_cobranca).
-- academias é lida pelo navegador só via policy de membro; escrita é só do servidor.
REVOKE ALL ON public.academias FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.academias TO authenticated;
GRANT ALL ON public.academias TO service_role;
