-- A regra de desistência também trava quando o grupo já tem participantes (eles aderiram sob aquelas condições).
CREATE OR REPLACE FUNCTION public.consortium_travar_financeiro()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.consortium_members WHERE group_id = OLD.id) AND (
       NEW.product_amount IS DISTINCT FROM OLD.product_amount
    OR NEW.admin_fee_pct IS DISTINCT FROM OLD.admin_fee_pct
    OR NEW.admin_fee_amount IS DISTINCT FROM OLD.admin_fee_amount
    OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
    OR NEW.installments_count IS DISTINCT FROM OLD.installments_count
    OR NEW.installment_amount IS DISTINCT FROM OLD.installment_amount
    OR NEW.due_day IS DISTINCT FROM OLD.due_day
    OR NEW.start_date IS DISTINCT FROM OLD.start_date
    OR NEW.cancel_free_days IS DISTINCT FROM OLD.cancel_free_days
    OR NEW.cancel_retention_pct IS DISTINCT FROM OLD.cancel_retention_pct
  ) THEN
    RAISE EXCEPTION 'Grupo com participantes: valor, taxa, prazo, vencimento e regra de desistência não podem mais ser alterados.';
  END IF;
  RETURN NEW;
END;
$$;
