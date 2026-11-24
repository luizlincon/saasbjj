-- Clube do Kimono: correções da auditoria de 2026-11-24 (antes do primeiro grupo real).
--
-- C1  Cota contemplada (ou já entregue) não pode desistir com devolução.
-- C2  Contemplação por REGRA FIXA e verificável: o banco calcula a cota a partir do número oficial da Loteria Federal,
--     sobre a lista de cotas aptas congelada na data do sorteio. Ninguém escolhe a cota. Rascunho não se apaga: anula-se,
--     com motivo. A mesma referência não vale duas vezes no grupo.
-- A1  "Em dia" é avaliado na DATA DO SORTEIO (pagamento conciliado depois, mas feito até a hora do sorteio, conta).
-- A2  Só concorre quem já pagou pelo menos uma parcela.
-- A3  Entrega só avança com apuração HOMOLOGADA desta cota; não se apaga; validada também na inserção.
-- A4  Pagamento que chega em parcela cancelada é lançado (o dinheiro nunca some) e fica na auditoria.
-- A9  Dono, grupo e data de adesão da cota não mudam depois de criada; "desistente" só com desistência registrada.
-- A11 Só se contempla em grupo ATIVO; a entrega só é liberada para cota em dia.

-- ============================================================ C1: desistência de cota contemplada
CREATE OR REPLACE FUNCTION public.consortium_validar_desistencia()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE d public.consortium_deliveries%ROWTYPE;
BEGIN
  SELECT * INTO d FROM public.consortium_deliveries WHERE member_id = NEW.member_id;
  IF FOUND AND d.status <> 'aguardando_contemplacao' THEN
    RAISE EXCEPTION 'A cota já foi contemplada (entrega: %): não pode desistir com devolução. Ela continua devendo as parcelas que faltam.', d.status;
  END IF;
  IF EXISTS (SELECT 1 FROM public.consortium_draws
              WHERE winner_member_id = NEW.member_id AND status = 'homologada') THEN
    RAISE EXCEPTION 'A cota já foi contemplada: não pode desistir com devolução.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_withdrawals_validar ON public.consortium_withdrawals;
CREATE TRIGGER t_consortium_withdrawals_validar BEFORE INSERT ON public.consortium_withdrawals
  FOR EACH ROW EXECUTE FUNCTION public.consortium_validar_desistencia();

-- ============================================================ C2/A1/A2: apuração por regra fixa
ALTER TABLE public.consortium_draws
  ADD COLUMN IF NOT EXISTS lottery_number text CHECK (lottery_number IS NULL OR lottery_number ~ '^[0-9]{1,9}$'),
  ADD COLUMN IF NOT EXISTS eligible_member_ids uuid[],
  ADD COLUMN IF NOT EXISTS void_reason text,
  ADD COLUMN IF NOT EXISTS voided_by uuid,
  ADD COLUMN IF NOT EXISTS voided_at timestamptz;

ALTER TABLE public.consortium_draws DROP CONSTRAINT IF EXISTS consortium_draws_status_check;
ALTER TABLE public.consortium_draws ADD CONSTRAINT consortium_draws_status_check
  CHECK (status IN ('rascunho', 'homologada', 'anulada'));

-- Cada cota é contemplada uma vez (apuração anulada não conta) e a mesma referência não vale duas vezes no grupo.
DROP INDEX IF EXISTS public.consortium_draws_vencedor_uidx;
CREATE UNIQUE INDEX consortium_draws_vencedor_uidx
  ON public.consortium_draws (winner_member_id) WHERE winner_member_id IS NOT NULL AND status <> 'anulada';
CREATE UNIQUE INDEX IF NOT EXISTS consortium_draws_referencia_uidx
  ON public.consortium_draws (group_id, lower(btrim(reference))) WHERE status <> 'anulada';

/**
 * Cotas aptas de um grupo NA DATA/HORA do sorteio, em ordem de número de cota. Apta =
 *  - cota ativa ou quitada, que já tinha aderido no dia do sorteio;
 *  - ainda não contemplada (apuração homologada que não seja esta);
 *  - com pelo menos uma parcela paga até a hora do sorteio;
 *  - sem parcela vencida antes do dia do sorteio que não estivesse paga até a hora do sorteio.
 */
CREATE OR REPLACE FUNCTION public.consortium_cotas_aptas(p_group uuid, p_drawn_at timestamptz, p_ignorar_apuracao uuid DEFAULT NULL)
RETURNS uuid[] LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT COALESCE(array_agg(m.id ORDER BY m.quota_number), '{}')
    FROM public.consortium_members m
   WHERE m.group_id = p_group
     AND m.status IN ('ativo', 'quitado')
     AND m.joined_at <= (p_drawn_at AT TIME ZONE 'America/Sao_Paulo')::date
     AND NOT EXISTS (SELECT 1 FROM public.consortium_draws d
                      WHERE d.winner_member_id = m.id AND d.status = 'homologada'
                        AND d.id IS DISTINCT FROM p_ignorar_apuracao)
     AND EXISTS (SELECT 1 FROM public.consortium_installments i
                  WHERE i.member_id = m.id AND i.status = 'pago' AND i.paid_at <= p_drawn_at)
     AND NOT EXISTS (SELECT 1 FROM public.consortium_installments i
                      WHERE i.member_id = m.id
                        AND i.status <> 'cancelado'
                        AND i.due_date < (p_drawn_at AT TIME ZONE 'America/Sao_Paulo')::date
                        AND NOT (i.status = 'pago' AND i.paid_at <= p_drawn_at));
$$;
REVOKE EXECUTE ON FUNCTION public.consortium_cotas_aptas(uuid, timestamptz, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consortium_cotas_aptas(uuid, timestamptz, uuid) TO authenticated, service_role;

/**
 * O banco calcula a cota: posição = (número oficial) mod (quantidade de aptas), contando da menor cota (posição 0).
 * A lista de aptas fica gravada na apuração. Vale no rascunho e é recalculada (e congelada) na homologação.
 */
CREATE OR REPLACE FUNCTION public.consortium_validar_apuracao()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  g public.consortium_groups%ROWTYPE;
  aptas uuid[];
  n integer;
  pos integer;
  cota integer;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status <> 'rascunho' THEN
    RAISE EXCEPTION 'A apuração é registrada como rascunho e só depois homologada.';
  END IF;
  IF NEW.status = 'anulada' THEN
    RETURN NEW; -- anulação é tratada em consortium_proteger_apuracao
  END IF;
  SELECT * INTO g FROM public.consortium_groups WHERE id = NEW.group_id;
  IF g.status <> 'ativo' THEN
    RAISE EXCEPTION 'O grupo % está "%": só se contempla em grupo ativo.', g.code, g.status;
  END IF;
  IF NEW.lottery_number IS NULL THEN
    RAISE EXCEPTION 'Informe o número oficial do sorteio (por exemplo, o 1º prêmio da Loteria Federal).';
  END IF;
  IF NEW.drawn_at > now() + interval '1 hour' THEN
    RAISE EXCEPTION 'A data do sorteio não pode estar no futuro.';
  END IF;

  aptas := public.consortium_cotas_aptas(NEW.group_id, NEW.drawn_at, NEW.id);
  n := COALESCE(array_length(aptas, 1), 0);
  IF n = 0 THEN
    RAISE EXCEPTION 'Nenhuma cota estava apta na data do sorteio (em dia e com ao menos uma parcela paga).';
  END IF;
  pos := (NEW.lottery_number::numeric % n)::integer;
  NEW.eligible_member_ids := aptas;
  NEW.winner_member_id := aptas[pos + 1];
  SELECT quota_number INTO cota FROM public.consortium_members WHERE id = NEW.winner_member_id;
  NEW.result := format('Número oficial %s. %s cota(s) apta(s). %s mod %s = %s: posição %s da lista, cota %s.',
                       NEW.lottery_number, n, NEW.lottery_number, n, pos, pos + 1, cota);
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_draws_validar ON public.consortium_draws;
CREATE TRIGGER t_consortium_draws_validar BEFORE INSERT OR UPDATE ON public.consortium_draws
  FOR EACH ROW EXECUTE FUNCTION public.consortium_validar_apuracao();

-- Homologada e anulada são definitivas; nada se apaga; rascunho só muda para homologada ou anulada (com motivo).
CREATE OR REPLACE FUNCTION public.consortium_proteger_apuracao()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Apuração não se apaga: anule o rascunho informando o motivo (fica no histórico).';
  END IF;
  IF OLD.status IN ('homologada', 'anulada') THEN
    RAISE EXCEPTION 'Apuração % não pode ser alterada.', OLD.status;
  END IF;
  IF NEW.status = 'anulada' THEN
    IF btrim(COALESCE(NEW.void_reason, '')) = '' THEN
      RAISE EXCEPTION 'Informe o motivo para anular a apuração.';
    END IF;
    NEW.voided_by := auth.uid();
    NEW.voided_at := now();
  END IF;
  IF NEW.status = 'homologada' THEN
    NEW.homologated_by := auth.uid();
    NEW.homologated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_draws_protegida ON public.consortium_draws;
CREATE TRIGGER t_consortium_draws_protegida BEFORE UPDATE OR DELETE ON public.consortium_draws
  FOR EACH ROW EXECUTE FUNCTION public.consortium_proteger_apuracao();

-- A administração registra, homologa e anula; apagar não existe mais.
DROP POLICY IF EXISTS "consortium_draws_admin_escrita" ON public.consortium_draws;
CREATE POLICY "consortium_draws_admin_insere" ON public.consortium_draws FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "consortium_draws_admin_altera" ON public.consortium_draws FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
REVOKE DELETE ON public.consortium_draws FROM authenticated;

-- ============================================================ A3/A11: entrega
CREATE OR REPLACE FUNCTION public.consortium_validar_entrega()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  ordem text[] := ARRAY['aguardando_contemplacao', 'contemplado', 'em_validacao', 'liberado', 'entregue'];
  de int;
  para int := array_position(ordem, NEW.status);
  m public.consortium_members%ROWTYPE;
  ap public.consortium_draws%ROWTYPE;
  hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Registro de entrega não se apaga.';
  END IF;
  IF TG_OP = 'INSERT' THEN
    de := 1;
  ELSE
    de := array_position(ordem, OLD.status);
    IF NEW.member_id <> OLD.member_id THEN
      RAISE EXCEPTION 'A entrega pertence a uma cota e não muda de cota.';
    END IF;
    IF OLD.status = 'entregue' AND (NEW.status <> OLD.status OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
                                    OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by) THEN
      RAISE EXCEPTION 'Entrega já concluída não pode ser alterada.';
    END IF;
    IF OLD.draw_id IS NOT NULL AND NEW.draw_id IS DISTINCT FROM OLD.draw_id THEN
      RAISE EXCEPTION 'A apuração da entrega não muda depois de definida.';
    END IF;
    IF NEW.status <> OLD.status AND para <> de + 1 THEN
      RAISE EXCEPTION 'A entrega avança uma etapa por vez (de % para % não é permitido).', OLD.status, NEW.status;
    END IF;
  END IF;

  IF NEW.status <> 'aguardando_contemplacao' THEN
    SELECT * INTO ap FROM public.consortium_draws WHERE id = NEW.draw_id;
    IF NOT FOUND OR ap.status <> 'homologada' OR ap.winner_member_id <> NEW.member_id THEN
      RAISE EXCEPTION 'A entrega só avança com uma apuração HOMOLOGADA desta cota.';
    END IF;
  ELSIF TG_OP = 'INSERT' AND NEW.draw_id IS NOT NULL THEN
    RAISE EXCEPTION 'Entrega nova começa aguardando a contemplação.';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status <> OLD.status AND NEW.status <> 'contemplado' THEN
    SELECT * INTO m FROM public.consortium_members WHERE id = NEW.member_id;
    IF m.status NOT IN ('ativo', 'quitado') THEN
      RAISE EXCEPTION 'A cota % está % e a entrega não avança.', m.quota_number, m.status;
    END IF;
    IF NEW.status = 'liberado' AND EXISTS (
         SELECT 1 FROM public.consortium_installments i
          WHERE i.member_id = NEW.member_id AND i.status IN ('pendente', 'vencido') AND i.due_date < hoje) THEN
      RAISE EXCEPTION 'A cota % tem parcela em atraso: regularize antes de liberar a entrega.', m.quota_number;
    END IF;
  END IF;

  IF NEW.status = 'liberado' AND (TG_OP = 'INSERT' OR OLD.status <> 'liberado') THEN
    NEW.authorized_by := COALESCE(auth.uid(), NEW.authorized_by);
    NEW.authorized_at := now();
    IF NEW.authorized_by IS NULL THEN RAISE EXCEPTION 'Informe quem autorizou a entrega.'; END IF;
  END IF;
  IF NEW.status = 'entregue' AND (TG_OP = 'INSERT' OR OLD.status <> 'entregue') THEN
    NEW.delivered_by := COALESCE(auth.uid(), NEW.delivered_by);
    NEW.delivered_at := COALESCE(NEW.delivered_at, now());
    IF NEW.delivered_by IS NULL THEN RAISE EXCEPTION 'Informe quem fez a entrega.'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_validar_entrega ON public.consortium_deliveries;
CREATE TRIGGER t_consortium_validar_entrega BEFORE INSERT OR UPDATE OR DELETE ON public.consortium_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.consortium_validar_entrega();

DROP POLICY IF EXISTS "consortium_deliveries_admin" ON public.consortium_deliveries;
CREATE POLICY "consortium_deliveries_admin_le" ON public.consortium_deliveries FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "consortium_deliveries_admin_altera" ON public.consortium_deliveries FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
REVOKE INSERT, DELETE ON public.consortium_deliveries FROM authenticated;

-- ============================================================ A4: pagamento em parcela cancelada
-- O lançamento entra sempre (o dinheiro foi recebido de verdade); a parcela continua cancelada e a auditoria registra.
CREATE OR REPLACE FUNCTION public.consortium_validar_pagamento()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.consortium_installments WHERE id = NEW.installment_id) THEN
    RAISE EXCEPTION 'Parcela do pagamento não encontrada.';
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================ A9: dados centrais da cota
CREATE OR REPLACE FUNCTION public.consortium_proteger_cota()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.group_id <> OLD.group_id OR NEW.student_id <> OLD.student_id OR NEW.joined_at <> OLD.joined_at THEN
    RAISE EXCEPTION 'Grupo, aluno e data de adesão da cota não mudam depois de criada.';
  END IF;
  IF NEW.status <> OLD.status THEN
    IF OLD.status IN ('desistente', 'cancelado') THEN
      RAISE EXCEPTION 'Cota % já encerrada não volta a valer.', OLD.quota_number;
    END IF;
    IF NEW.status = 'desistente' AND NOT EXISTS (SELECT 1 FROM public.consortium_withdrawals WHERE member_id = NEW.id) THEN
      RAISE EXCEPTION 'Use "Desistência" para encerrar a cota (o cálculo da devolução fica registrado).';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_members_proteger ON public.consortium_members;
CREATE TRIGGER t_consortium_members_proteger BEFORE UPDATE ON public.consortium_members
  FOR EACH ROW EXECUTE FUNCTION public.consortium_proteger_cota();
