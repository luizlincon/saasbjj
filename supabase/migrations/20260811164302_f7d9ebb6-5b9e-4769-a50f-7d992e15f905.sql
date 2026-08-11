-- Migração para Camada 2A: Motor Financeiro + Asaas + Status Automático

-- 1. Extender tabela de cobranças com campos Asaas
ALTER TABLE public.charges
ADD COLUMN IF NOT EXISTS asaas_subscription_id text,
ADD COLUMN IF NOT EXISTS pix_qr_code text,
ADD COLUMN IF NOT EXISTS pix_copy_paste text,
ADD COLUMN IF NOT EXISTS payment_log jsonb DEFAULT '[]'::jsonb;

-- (asaas_payment_id e invoice_url já existem)

-- 2. Garantir asaas_customer_id nas entidades financeiras
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS asaas_customer_id text;
ALTER TABLE public.guardians ADD COLUMN IF NOT EXISTS asaas_customer_id text;

-- 3. Tabela de logs de pagamento para idempotência e auditoria
CREATE TABLE IF NOT EXISTS public.payment_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    asaas_event_id text UNIQUE,
    event_type text NOT NULL,
    payload jsonb NOT NULL,
    processed_at timestamptz DEFAULT now(),
    status text DEFAULT 'pending', -- pending, processed, failed
    error_message text
);

GRANT SELECT, INSERT, UPDATE ON public.payment_events TO authenticated;
GRANT ALL ON public.payment_events TO service_role;

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all payment events" 
ON public.payment_events FOR SELECT TO authenticated 
USING (public.has_role(auth.uid(), 'admin'));

-- 4. Funções e Gatilhos de Automação de Status

-- Função para atualizar o status do aluno baseado nas suas cobranças
CREATE OR REPLACE FUNCTION public.sync_student_status()
RETURNS trigger AS $$
DECLARE
    v_student_id uuid;
    v_has_overdue boolean;
    v_current_status text;
BEGIN
    -- Determina o ID do aluno
    IF TG_TABLE_NAME = 'charges' THEN
        v_student_id := NEW.student_id;
    ELSIF TG_TABLE_NAME = 'students' THEN
        v_student_id := NEW.id;
    END IF;

    -- Se for cancelado ou suspenso manualmente, não alteramos automaticamente
    SELECT status::text INTO v_current_status FROM public.students WHERE id = v_student_id;
    IF v_current_status IN ('cancelado', 'suspenso') THEN
        RETURN NEW;
    END IF;

    -- Verifica se existe alguma cobrança vencida ('vencido' no enum)
    SELECT EXISTS (
        SELECT 1 FROM public.charges 
        WHERE student_id = v_student_id 
        AND status = 'vencido'::public.charge_status
    ) INTO v_has_overdue;

    IF v_has_overdue THEN
        UPDATE public.students SET status = 'inadimplente'::public.student_status 
        WHERE id = v_student_id AND status != 'inadimplente'::public.student_status;
    ELSE
        -- Se não tem vencida, verifica se era inadimplente e volta para ativo ('ativo' no enum)
        UPDATE public.students SET status = 'ativo'::public.student_status 
        WHERE id = v_student_id 
        AND status = 'inadimplente'::public.student_status;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Gatilho nas cobranças
DROP TRIGGER IF EXISTS tr_sync_status_on_charge ON public.charges;
CREATE TRIGGER tr_sync_status_on_charge
AFTER INSERT OR UPDATE OF status ON public.charges
FOR EACH ROW EXECUTE FUNCTION public.sync_student_status();

-- 5. View consolidada para Dashboard Financeiro
CREATE OR REPLACE VIEW public.admin_financial_stats AS
SELECT
    (SELECT count(*) FROM public.students WHERE status = 'ativo'::public.student_status) as active_students,
    (SELECT count(*) FROM public.students WHERE status = 'inadimplente'::public.student_status) as overdue_students,
    (SELECT COALESCE(sum(amount), 0) FROM public.charges WHERE status = 'pago'::public.charge_status AND paid_at >= date_trunc('month', now())) as monthly_revenue,
    (SELECT COALESCE(sum(amount), 0) FROM public.charges WHERE status = 'pendente'::public.charge_status AND due_date >= date_trunc('month', now())::date) as pending_revenue,
    (SELECT COALESCE(sum(amount), 0) FROM public.charges WHERE status = 'vencido'::public.charge_status) as total_overdue_amount;

GRANT SELECT ON public.admin_financial_stats TO authenticated;
