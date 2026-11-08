-- Com participantes no grupo, valor, taxa, prazo e vencimento não mudam mais (as parcelas já nasceram com eles).
-- A regra existe no banco para valer mesmo que alguém altere por fora da tela.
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
  ) THEN
    RAISE EXCEPTION 'Grupo com participantes: valor, taxa, prazo e vencimento não podem mais ser alterados.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_travar_financeiro ON public.consortium_groups;
CREATE TRIGGER t_consortium_travar_financeiro BEFORE UPDATE ON public.consortium_groups
  FOR EACH ROW EXECUTE FUNCTION public.consortium_travar_financeiro();
