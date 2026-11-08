-- Módulo Consórcio Progressive (fase 2): grupos, participantes, parcelas, pagamentos, apurações, entregas,
-- documentos e auditoria. Totalmente separado de `charges` (mensalidades): nada daqui entra na régua, na
-- inadimplência ou no bloqueio de presença da academia.
-- Leitura só da administração; escritas financeiras e de apuração passam pelo servidor (service_role).

-- ---------------------------------------------------------------- grupos
CREATE TABLE IF NOT EXISTS public.consortium_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  product_name text NOT NULL DEFAULT 'Kimono Progressive',
  product_amount numeric(10,2) NOT NULL CHECK (product_amount > 0),
  admin_fee_pct numeric(5,2) NOT NULL DEFAULT 10 CHECK (admin_fee_pct BETWEEN 0 AND 100),
  admin_fee_amount numeric(10,2) NOT NULL,
  total_amount numeric(10,2) NOT NULL,
  max_members integer NOT NULL CHECK (max_members BETWEEN 1 AND 500),
  installments_count integer NOT NULL DEFAULT 10 CHECK (installments_count BETWEEN 1 AND 60),
  installment_amount numeric(10,2) NOT NULL,
  due_day integer NOT NULL DEFAULT 10 CHECK (due_day BETWEEN 1 AND 31),
  start_date date NOT NULL,
  end_date date,
  unit text NOT NULL DEFAULT 'Matriz',
  status text NOT NULL DEFAULT 'em_formacao'
    CHECK (status IN ('em_formacao','aguardando_aprovacao','ativo','suspenso','encerrado')),
  rules_notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- participantes / cotas
CREATE TABLE IF NOT EXISTS public.consortium_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.consortium_groups(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  payer_guardian_id uuid REFERENCES public.guardians(id) ON DELETE SET NULL,
  quota_number integer NOT NULL CHECK (quota_number >= 1),
  kimono_model text,
  kimono_size text,
  kimono_color text,
  joined_at date NOT NULL DEFAULT current_date,
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','quitado','desistente','cancelado')),
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, quota_number)
);
CREATE INDEX IF NOT EXISTS consortium_members_student_idx ON public.consortium_members (student_id);
CREATE INDEX IF NOT EXISTS consortium_members_group_idx ON public.consortium_members (group_id);

-- ---------------------------------------------------------------- parcelas
CREATE TABLE IF NOT EXISTS public.consortium_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.consortium_members(id) ON DELETE RESTRICT,
  number integer NOT NULL CHECK (number >= 1),
  due_date date NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','pago','vencido','cancelado')),
  paid_at timestamptz,
  paid_amount numeric(10,2),
  asaas_payment_id text UNIQUE,
  invoice_url text,
  pix_copy_paste text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (member_id, number)
);
CREATE INDEX IF NOT EXISTS consortium_installments_due_idx ON public.consortium_installments (due_date, status);

-- ---------------------------------------------------------------- documentos (arquivos ficam no disco da VPS)
CREATE TABLE IF NOT EXISTS public.consortium_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid REFERENCES public.consortium_groups(id) ON DELETE RESTRICT,
  member_id uuid REFERENCES public.consortium_members(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('comprovante_pagamento','apuracao','recebimento','regulamento','outro')),
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  storage_path text NOT NULL UNIQUE,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- pagamentos (cada baixa, automática ou manual)
CREATE TABLE IF NOT EXISTS public.consortium_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installment_id uuid NOT NULL REFERENCES public.consortium_installments(id) ON DELETE RESTRICT,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL CHECK (method IN ('pix','boleto','cartao','dinheiro','debito','transferencia')),
  source text NOT NULL CHECK (source IN ('asaas','manual')),
  paid_at timestamptz NOT NULL DEFAULT now(),
  received_by uuid,
  proof_document_id uuid REFERENCES public.consortium_documents(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- apurações (registro da referência oficial; sem sorteador próprio)
CREATE TABLE IF NOT EXISTS public.consortium_draws (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.consortium_groups(id) ON DELETE RESTRICT,
  reference text NOT NULL,
  authority text,
  drawn_at timestamptz NOT NULL,
  result text NOT NULL,
  winner_member_id uuid REFERENCES public.consortium_members(id) ON DELETE RESTRICT,
  proof_document_id uuid REFERENCES public.consortium_documents(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','homologada')),
  homologated_by uuid,
  homologated_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS consortium_draws_group_idx ON public.consortium_draws (group_id);

-- ---------------------------------------------------------------- entregas
CREATE TABLE IF NOT EXISTS public.consortium_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL UNIQUE REFERENCES public.consortium_members(id) ON DELETE RESTRICT,
  draw_id uuid REFERENCES public.consortium_draws(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'aguardando_contemplacao'
    CHECK (status IN ('aguardando_contemplacao','contemplado','em_validacao','liberado','entregue')),
  contemplated_at date,
  authorized_by uuid,
  authorized_at timestamptz,
  delivered_at timestamptz,
  delivered_by uuid,
  receipt_document_id uuid REFERENCES public.consortium_documents(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- auditoria (só inserção)
CREATE TABLE IF NOT EXISTS public.consortium_audit_logs (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  group_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS consortium_audit_entity_idx ON public.consortium_audit_logs (entity, entity_id);

-- ---------------------------------------------------------------- gatilhos
CREATE TRIGGER t_consortium_groups BEFORE UPDATE ON public.consortium_groups FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_consortium_members BEFORE UPDATE ON public.consortium_members FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_consortium_installments BEFORE UPDATE ON public.consortium_installments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_consortium_deliveries BEFORE UPDATE ON public.consortium_deliveries FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Auditoria só pode crescer: nada de editar ou apagar o histórico.
CREATE OR REPLACE FUNCTION public.consortium_bloquear_alteracao()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Registro imutável (%): não pode ser alterado nem apagado.', TG_TABLE_NAME;
END;
$$;
CREATE TRIGGER t_consortium_audit_imutavel BEFORE UPDATE OR DELETE ON public.consortium_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.consortium_bloquear_alteracao();

-- Apuração homologada é imutável (e não se apaga); rascunho pode ser corrigido até a homologação.
CREATE OR REPLACE FUNCTION public.consortium_proteger_apuracao()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'homologada' THEN
      RAISE EXCEPTION 'Apuração homologada não pode ser apagada.';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'homologada' THEN
    RAISE EXCEPTION 'Apuração homologada não pode ser alterada.';
  END IF;
  IF NEW.status = 'homologada' THEN
    IF NEW.winner_member_id IS NULL THEN
      RAISE EXCEPTION 'Informe a cota contemplada antes de homologar.';
    END IF;
    NEW.homologated_at := COALESCE(NEW.homologated_at, now());
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER t_consortium_draws_protegida BEFORE UPDATE OR DELETE ON public.consortium_draws
  FOR EACH ROW EXECUTE FUNCTION public.consortium_proteger_apuracao();

-- Auditoria automática das tabelas de gestão (quem, o quê, antes e depois).
CREATE OR REPLACE FUNCTION public.consortium_auditar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  linha jsonb := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  grupo uuid;
BEGIN
  grupo := CASE WHEN TG_TABLE_NAME = 'consortium_groups' THEN (linha->>'id')::uuid ELSE NULLIF(linha->>'group_id','')::uuid END;
  INSERT INTO public.consortium_audit_logs (actor, action, entity, entity_id, group_id, details)
  VALUES (
    auth.uid(),
    lower(TG_OP),
    TG_TABLE_NAME,
    (linha->>'id')::uuid,
    grupo,
    CASE TG_OP
      WHEN 'UPDATE' THEN jsonb_build_object('antes', to_jsonb(OLD), 'depois', to_jsonb(NEW))
      WHEN 'DELETE' THEN jsonb_build_object('antes', to_jsonb(OLD))
      ELSE jsonb_build_object('depois', to_jsonb(NEW))
    END
  );
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER a_consortium_groups AFTER INSERT OR UPDATE OR DELETE ON public.consortium_groups FOR EACH ROW EXECUTE FUNCTION public.consortium_auditar();
CREATE TRIGGER a_consortium_members AFTER INSERT OR UPDATE OR DELETE ON public.consortium_members FOR EACH ROW EXECUTE FUNCTION public.consortium_auditar();
CREATE TRIGGER a_consortium_draws AFTER INSERT OR UPDATE OR DELETE ON public.consortium_draws FOR EACH ROW EXECUTE FUNCTION public.consortium_auditar();
CREATE TRIGGER a_consortium_deliveries AFTER INSERT OR UPDATE ON public.consortium_deliveries FOR EACH ROW EXECUTE FUNCTION public.consortium_auditar();

-- ---------------------------------------------------------------- segurança (RLS)
ALTER TABLE public.consortium_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consortium_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consortium_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consortium_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consortium_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consortium_draws ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consortium_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consortium_audit_logs ENABLE ROW LEVEL SECURITY;

-- Grupos, participantes e entregas: a administração lê e gerencia direto. O resto é só leitura (escrita pelo servidor).
CREATE POLICY "consortium_groups_admin" ON public.consortium_groups FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "consortium_members_admin" ON public.consortium_members FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "consortium_deliveries_admin" ON public.consortium_deliveries FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "consortium_installments_leitura" ON public.consortium_installments FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "consortium_documents_leitura" ON public.consortium_documents FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "consortium_payments_leitura" ON public.consortium_payments FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "consortium_draws_leitura" ON public.consortium_draws FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "consortium_audit_leitura" ON public.consortium_audit_logs FOR SELECT TO authenticated USING (public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.consortium_groups, public.consortium_members, public.consortium_deliveries TO authenticated;
GRANT SELECT ON public.consortium_installments, public.consortium_documents, public.consortium_payments,
  public.consortium_draws, public.consortium_audit_logs TO authenticated;
GRANT ALL ON public.consortium_groups, public.consortium_members, public.consortium_installments, public.consortium_documents,
  public.consortium_payments, public.consortium_draws, public.consortium_deliveries, public.consortium_audit_logs TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.consortium_audit_logs_id_seq TO service_role;
