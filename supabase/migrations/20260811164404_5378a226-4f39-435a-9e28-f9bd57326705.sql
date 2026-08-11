-- Corrigindo campos da tabela payment_events para alinhar com o esperado e o linter
ALTER TABLE public.payment_events DROP COLUMN IF EXISTS asaas_event_id;
ALTER TABLE public.payment_events DROP COLUMN IF EXISTS event_type;
ALTER TABLE public.payment_events DROP COLUMN IF EXISTS processed_at;
ALTER TABLE public.payment_events DROP COLUMN IF EXISTS error_message;

-- Adicionar colunas corretas conforme o projeto espera ou corrigir tipos
-- O erro do TS diz que as colunas são: asaas_event, charge_id, id, payload, received_at
ALTER TABLE public.payment_events ADD COLUMN IF NOT EXISTS asaas_event_id text UNIQUE;
ALTER TABLE public.payment_events ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending';
ALTER TABLE public.payment_events ADD COLUMN IF NOT EXISTS error_message text;
ALTER TABLE public.payment_events ADD COLUMN IF NOT EXISTS processed_at timestamptz DEFAULT now();

-- Ajuste na view para usar os nomes de colunas corretos do enum (já corrigido na migração anterior mas reforçando)
CREATE OR REPLACE VIEW public.admin_financial_stats AS
SELECT
    (SELECT count(*) FROM public.students WHERE status = 'ativo'::public.student_status) as active_students,
    (SELECT count(*) FROM public.students WHERE status = 'inadimplente'::public.student_status) as overdue_students,
    (SELECT COALESCE(sum(amount), 0) FROM public.charges WHERE status = 'pago'::public.charge_status AND paid_at >= date_trunc('month', now())) as monthly_revenue,
    (SELECT COALESCE(sum(amount), 0) FROM public.charges WHERE status = 'pendente'::public.charge_status AND due_date >= date_trunc('month', now())::date) as pending_revenue,
    (SELECT COALESCE(sum(amount), 0) FROM public.charges WHERE status = 'vencido'::public.charge_status) as total_overdue_amount;

-- Segurança: Revogar execute público de funções sensitivas
REVOKE EXECUTE ON FUNCTION public.sync_student_status() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_student_status() TO service_role;
