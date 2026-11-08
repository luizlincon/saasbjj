-- Uma mensalidade por matricula e vencimento. Impede cobranca duplicada se dois ciclos do agendador (gerar
-- mensalidades) se cruzarem. Cobranca de produto (product_id preenchido) e cancelada ficam de fora.
CREATE UNIQUE INDEX IF NOT EXISTS charges_mensalidade_uidx
  ON public.charges (enrollment_id, due_date)
  WHERE product_id IS NULL AND enrollment_id IS NOT NULL AND status <> 'cancelado';
