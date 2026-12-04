-- Notificações no celular (Web Push): lembrete de aula ~1 h antes. Aplicar ANTES do deploy desta versão.
-- Só o servidor (service role) lê e grava: o navegador nunca fala com estas tabelas, só com as server functions.

CREATE TABLE IF NOT EXISTS public.push_inscricoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  aparelho text,
  created_at timestamptz NOT NULL DEFAULT now(),
  ultimo_envio_em timestamptz,
  falhas integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_inscricoes_user_id_idx ON public.push_inscricoes (user_id);
ALTER TABLE public.push_inscricoes ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.push_inscricoes IS 'Aparelhos que aceitaram notificações (Web Push). Só service role; sem políticas para authenticated.';

-- Um lembrete por pessoa, turma e dia: a linha é reservada ANTES do envio (o timer de 15 min pode passar duas vezes na janela).
CREATE TABLE IF NOT EXISTS public.push_lembretes_aula (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  data date NOT NULL,
  enviado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, class_id, data)
);
ALTER TABLE public.push_lembretes_aula ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.push_lembretes_aula IS 'Lembretes de aula já enviados (idempotência). Só service role.';

GRANT ALL ON public.push_inscricoes TO service_role;
GRANT ALL ON public.push_lembretes_aula TO service_role;

NOTIFY pgrst, 'reload schema';
