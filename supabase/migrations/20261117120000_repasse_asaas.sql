-- Repasse do Asaas para a conta PJ: o portal soma SÓ o que ele mesmo recebeu (a conta do Asaas é compartilhada com outros
-- projetos) e transfere essa soma por Pix nos dias 6, 11, 16, 21 e 26.

-- 1) Cada repasse (uma linha por data prevista; `data_ref` único impede repassar duas vezes no mesmo dia)
CREATE TABLE public.repasses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  data_ref DATE NOT NULL UNIQUE,
  valor NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  status TEXT NOT NULL DEFAULT 'em_andamento' CHECK (status IN ('em_andamento', 'enviado', 'concluido', 'falhou', 'sem_valor')),
  asaas_transfer_id TEXT,
  tentativas INTEGER NOT NULL DEFAULT 0,
  erro TEXT CHECK (erro IS NULL OR char_length(erro) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER repasses_updated_at BEFORE UPDATE ON public.repasses
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) Livro-caixa: cada pagamento recebido pelo portal (valor LÍQUIDO, já sem a taxa do Asaas). `repasse_id` nulo = ainda não repassado
CREATE TABLE public.repasse_recebimentos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asaas_payment_id TEXT NOT NULL UNIQUE,
  valor_bruto NUMERIC(12,2) NOT NULL CHECK (valor_bruto >= 0),
  valor_liquido NUMERIC(12,2) NOT NULL CHECK (valor_liquido >= 0),
  forma TEXT,
  recebido_em DATE NOT NULL,
  estornado BOOLEAN NOT NULL DEFAULT false,
  repasse_id UUID REFERENCES public.repasses(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX repasse_recebimentos_pendentes_idx ON public.repasse_recebimentos (recebido_em) WHERE repasse_id IS NULL AND NOT estornado;
CREATE INDEX repasse_recebimentos_repasse_idx ON public.repasse_recebimentos (repasse_id);

-- 3) Só a administração enxerga (o portal escreve pelo cliente de serviço)
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['repasses', 'repasse_recebimentos'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('CREATE POLICY "%s_admin_le" ON public.%I FOR SELECT TO authenticated USING (public.is_admin())', t, t);
  END LOOP;
END $$;
