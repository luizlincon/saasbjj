-- Clube do Kimono: regras que o banco garante sozinho (nada depende da tela estar certa) e registro de desistências.

-- ============================================================ contemplação
-- Cada participante é contemplado uma única vez.
CREATE UNIQUE INDEX IF NOT EXISTS consortium_draws_vencedor_uidx
  ON public.consortium_draws (winner_member_id) WHERE winner_member_id IS NOT NULL;

-- O contemplado precisa ser cota ATIVA do mesmo grupo; apuração nasce sempre como rascunho (homologar é um passo à parte).
CREATE OR REPLACE FUNCTION public.consortium_validar_apuracao()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE m public.consortium_members%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'homologada' THEN
    RAISE EXCEPTION 'A apuração é registrada como rascunho e só depois homologada.';
  END IF;
  IF NEW.winner_member_id IS NOT NULL THEN
    SELECT * INTO m FROM public.consortium_members WHERE id = NEW.winner_member_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cota contemplada não encontrada.'; END IF;
    IF m.group_id <> NEW.group_id THEN
      RAISE EXCEPTION 'A cota contemplada não pertence a este grupo.';
    END IF;
    IF m.status NOT IN ('ativo', 'quitado') THEN
      RAISE EXCEPTION 'A cota % está % e não pode ser contemplada.', m.quota_number, m.status;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_draws_validar ON public.consortium_draws;
CREATE TRIGGER t_consortium_draws_validar BEFORE INSERT OR UPDATE ON public.consortium_draws
  FOR EACH ROW EXECUTE FUNCTION public.consortium_validar_apuracao();

-- Toda cota ganha seu registro de entrega ao nascer; homologar a apuração marca a cota como contemplada.
CREATE OR REPLACE FUNCTION public.consortium_criar_entrega()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.consortium_deliveries (member_id) VALUES (NEW.id) ON CONFLICT (member_id) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_members_entrega ON public.consortium_members;
CREATE TRIGGER t_consortium_members_entrega AFTER INSERT ON public.consortium_members
  FOR EACH ROW EXECUTE FUNCTION public.consortium_criar_entrega();
INSERT INTO public.consortium_deliveries (member_id)
  SELECT id FROM public.consortium_members ON CONFLICT (member_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.consortium_aplicar_contemplacao()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'homologada' AND OLD.status <> 'homologada' THEN
    INSERT INTO public.consortium_deliveries (member_id, draw_id, status, contemplated_at)
    VALUES (NEW.winner_member_id, NEW.id, 'contemplado', NEW.drawn_at::date)
    ON CONFLICT (member_id) DO UPDATE
      SET draw_id = EXCLUDED.draw_id, status = 'contemplado', contemplated_at = EXCLUDED.contemplated_at
      WHERE public.consortium_deliveries.status = 'aguardando_contemplacao';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_draws_aplicar ON public.consortium_draws;
CREATE TRIGGER t_consortium_draws_aplicar AFTER UPDATE ON public.consortium_draws
  FOR EACH ROW EXECUTE FUNCTION public.consortium_aplicar_contemplacao();

-- A administração registra e homologa apurações direto (o gatilho de imutabilidade continua valendo); o autor fica na auditoria.
CREATE POLICY "consortium_draws_admin_escrita" ON public.consortium_draws FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
GRANT INSERT, UPDATE, DELETE ON public.consortium_draws TO authenticated;

-- ============================================================ parcelas e pagamentos
-- Parcela dentro do número de parcelas do grupo, em cota ativa; parcela paga é definitiva; nada se apaga.
CREATE OR REPLACE FUNCTION public.consortium_validar_parcela()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE g public.consortium_groups%ROWTYPE; m public.consortium_members%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Parcela não se apaga: cancele-a (fica no histórico).';
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO m FROM public.consortium_members WHERE id = NEW.member_id;
    SELECT * INTO g FROM public.consortium_groups WHERE id = m.group_id;
    IF NEW.number > g.installments_count THEN
      RAISE EXCEPTION 'O grupo % tem % parcelas: a parcela % não existe.', g.code, g.installments_count, NEW.number;
    END IF;
    IF m.status IN ('desistente', 'cancelado') THEN
      RAISE EXCEPTION 'A cota % está % e não recebe parcelas.', m.quota_number, m.status;
    END IF;
  ELSE
    IF OLD.status = 'pago' AND (NEW.status <> 'pago' OR NEW.amount <> OLD.amount OR NEW.due_date <> OLD.due_date
                                OR NEW.number <> OLD.number OR NEW.member_id <> OLD.member_id) THEN
      RAISE EXCEPTION 'Parcela paga não pode ser alterada.';
    END IF;
    IF OLD.status = 'cancelado' AND NEW.status <> 'cancelado' THEN
      RAISE EXCEPTION 'Parcela cancelada não volta a valer: gere outra.';
    END IF;
    IF NEW.number <> OLD.number OR NEW.member_id <> OLD.member_id THEN
      RAISE EXCEPTION 'Cota e número da parcela não mudam.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_installments_validar ON public.consortium_installments;
CREATE TRIGGER t_consortium_installments_validar BEFORE INSERT OR UPDATE OR DELETE ON public.consortium_installments
  FOR EACH ROW EXECUTE FUNCTION public.consortium_validar_parcela();

-- Pagamento é um lançamento: nunca muda nem se apaga, e só entra em parcela que ainda vale.
CREATE OR REPLACE FUNCTION public.consortium_validar_pagamento()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i public.consortium_installments%ROWTYPE;
BEGIN
  SELECT * INTO i FROM public.consortium_installments WHERE id = NEW.installment_id;
  IF i.status = 'cancelado' THEN RAISE EXCEPTION 'Parcela cancelada não recebe pagamento.'; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_payments_validar ON public.consortium_payments;
CREATE TRIGGER t_consortium_payments_validar BEFORE INSERT ON public.consortium_payments
  FOR EACH ROW EXECUTE FUNCTION public.consortium_validar_pagamento();
DROP TRIGGER IF EXISTS t_consortium_payments_imutavel ON public.consortium_payments;
CREATE TRIGGER t_consortium_payments_imutavel BEFORE UPDATE OR DELETE ON public.consortium_payments
  FOR EACH ROW EXECUTE FUNCTION public.consortium_bloquear_alteracao();

-- Auditoria das parcelas e dos pagamentos, com o grupo resolvido pela cota.
CREATE OR REPLACE FUNCTION public.consortium_auditar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  linha jsonb := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  grupo uuid;
BEGIN
  grupo := CASE TG_TABLE_NAME
    WHEN 'consortium_groups' THEN (linha->>'id')::uuid
    WHEN 'consortium_installments' THEN (SELECT group_id FROM public.consortium_members WHERE id = (linha->>'member_id')::uuid)
    WHEN 'consortium_payments' THEN (SELECT m.group_id FROM public.consortium_installments i
                                       JOIN public.consortium_members m ON m.id = i.member_id
                                      WHERE i.id = (linha->>'installment_id')::uuid)
    WHEN 'consortium_withdrawals' THEN NULLIF(linha->>'group_id','')::uuid
    ELSE NULLIF(linha->>'group_id','')::uuid
  END;
  INSERT INTO public.consortium_audit_logs (actor, action, entity, entity_id, group_id, details)
  VALUES (
    auth.uid(), lower(TG_OP), TG_TABLE_NAME, (linha->>'id')::uuid, grupo,
    CASE TG_OP
      WHEN 'UPDATE' THEN jsonb_build_object('antes', to_jsonb(OLD), 'depois', to_jsonb(NEW))
      WHEN 'DELETE' THEN jsonb_build_object('antes', to_jsonb(OLD))
      ELSE jsonb_build_object('depois', to_jsonb(NEW))
    END
  );
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
DROP TRIGGER IF EXISTS a_consortium_installments ON public.consortium_installments;
CREATE TRIGGER a_consortium_installments AFTER INSERT OR UPDATE ON public.consortium_installments
  FOR EACH ROW EXECUTE FUNCTION public.consortium_auditar();
DROP TRIGGER IF EXISTS a_consortium_payments ON public.consortium_payments;
CREATE TRIGGER a_consortium_payments AFTER INSERT ON public.consortium_payments
  FOR EACH ROW EXECUTE FUNCTION public.consortium_auditar();

-- ============================================================ desistências
CREATE TABLE IF NOT EXISTS public.consortium_withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL UNIQUE REFERENCES public.consortium_members(id) ON DELETE RESTRICT,
  group_id uuid NOT NULL REFERENCES public.consortium_groups(id) ON DELETE RESTRICT,
  requested_at timestamptz NOT NULL DEFAULT now(),
  joined_at date NOT NULL,
  paid_total numeric(10,2) NOT NULL CHECK (paid_total >= 0),
  free_period boolean NOT NULL,
  retained numeric(10,2) NOT NULL CHECK (retained >= 0),
  refund_due numeric(10,2) NOT NULL CHECK (refund_due >= 0),
  refund_status text NOT NULL DEFAULT 'pendente' CHECK (refund_status IN ('pendente', 'devolvido', 'dispensado')),
  refunded_at timestamptz,
  refunded_by uuid,
  note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (retained + refund_due = paid_total)
);
CREATE INDEX IF NOT EXISTS consortium_withdrawals_group_idx ON public.consortium_withdrawals (group_id);
ALTER TABLE public.consortium_withdrawals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "consortium_withdrawals_leitura" ON public.consortium_withdrawals FOR SELECT TO authenticated USING (public.is_admin());
GRANT SELECT ON public.consortium_withdrawals TO authenticated;
GRANT ALL ON public.consortium_withdrawals TO service_role;
CREATE TRIGGER a_consortium_withdrawals AFTER INSERT OR UPDATE ON public.consortium_withdrawals
  FOR EACH ROW EXECUTE FUNCTION public.consortium_auditar();
