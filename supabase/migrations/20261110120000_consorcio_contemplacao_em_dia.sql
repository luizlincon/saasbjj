-- Regra do dono: quem está em atraso NÃO pode ser contemplado (vale na gravação do rascunho e de novo na homologação).
CREATE OR REPLACE FUNCTION public.consortium_validar_apuracao()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  m public.consortium_members%ROWTYPE;
  hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  atrasadas integer;
  total integer;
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
    SELECT count(*) FILTER (WHERE status <> 'cancelado'),
           count(*) FILTER (WHERE status IN ('pendente', 'vencido') AND due_date < hoje)
      INTO total, atrasadas
      FROM public.consortium_installments WHERE member_id = m.id;
    IF total = 0 THEN
      RAISE EXCEPTION 'A cota % ainda não tem parcelas geradas e não pode ser contemplada.', m.quota_number;
    END IF;
    IF atrasadas > 0 THEN
      RAISE EXCEPTION 'A cota % está em atraso (% parcela(s) vencida(s)) e não pode ser contemplada.', m.quota_number, atrasadas;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
