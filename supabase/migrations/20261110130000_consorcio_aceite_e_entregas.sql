-- Clube do Kimono: aceite do regulamento na adesão e regras de avanço das entregas.

-- ============================================================ aceite do regulamento
-- Guarda quando o participante aceitou e o TEXTO exato que ele recebeu (mudar o regulamento do grupo depois não reescreve a história).
ALTER TABLE public.consortium_members
  ADD COLUMN IF NOT EXISTS regulation_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS regulation_accepted_by uuid,
  ADD COLUMN IF NOT EXISTS regulation_text text;

CREATE OR REPLACE FUNCTION public.consortium_exigir_aceite()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.regulation_accepted_at IS NULL OR NULLIF(btrim(COALESCE(NEW.regulation_text, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A adesão exige o aceite do regulamento (registre o texto apresentado ao participante).';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_exigir_aceite ON public.consortium_members;
CREATE TRIGGER t_consortium_exigir_aceite BEFORE INSERT ON public.consortium_members
  FOR EACH ROW EXECUTE FUNCTION public.consortium_exigir_aceite();

-- O aceite não se edita depois de registrado.
CREATE OR REPLACE FUNCTION public.consortium_proteger_aceite()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.regulation_accepted_at IS DISTINCT FROM OLD.regulation_accepted_at
     OR NEW.regulation_accepted_by IS DISTINCT FROM OLD.regulation_accepted_by
     OR NEW.regulation_text IS DISTINCT FROM OLD.regulation_text THEN
    RAISE EXCEPTION 'O aceite do regulamento não pode ser alterado.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_proteger_aceite ON public.consortium_members;
CREATE TRIGGER t_consortium_proteger_aceite BEFORE UPDATE ON public.consortium_members
  FOR EACH ROW EXECUTE FUNCTION public.consortium_proteger_aceite();

-- ============================================================ entregas
-- A entrega só anda na ordem (sem pular nem voltar), só depois de uma apuração homologada, só de cota ativa,
-- e quem autorizou / quem entregou fica gravado.
CREATE OR REPLACE FUNCTION public.consortium_validar_entrega()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  ordem text[] := ARRAY['aguardando_contemplacao', 'contemplado', 'em_validacao', 'liberado', 'entregue'];
  de int := array_position(ordem, OLD.status);
  para int := array_position(ordem, NEW.status);
  m public.consortium_members%ROWTYPE;
BEGIN
  IF NEW.member_id <> OLD.member_id THEN
    RAISE EXCEPTION 'A entrega pertence a uma cota e não muda de cota.';
  END IF;
  IF OLD.status = 'entregue' AND (NEW.status <> OLD.status OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
                                  OR NEW.delivered_by IS DISTINCT FROM OLD.delivered_by) THEN
    RAISE EXCEPTION 'Entrega já concluída não pode ser alterada.';
  END IF;
  IF NEW.status <> OLD.status THEN
    IF para <> de + 1 THEN
      RAISE EXCEPTION 'A entrega avança uma etapa por vez (de % para % não é permitido).', OLD.status, NEW.status;
    END IF;
    IF NEW.status <> 'contemplado' THEN
      SELECT * INTO m FROM public.consortium_members WHERE id = NEW.member_id;
      IF m.status NOT IN ('ativo', 'quitado') THEN
        RAISE EXCEPTION 'A cota % está % e a entrega não avança.', m.quota_number, m.status;
      END IF;
    END IF;
  END IF;
  IF NEW.status <> 'aguardando_contemplacao' AND NEW.draw_id IS NULL THEN
    RAISE EXCEPTION 'A entrega só avança depois de uma apuração homologada.';
  END IF;
  IF NEW.status = 'liberado' AND OLD.status <> 'liberado' THEN
    NEW.authorized_by := COALESCE(NEW.authorized_by, auth.uid());
    NEW.authorized_at := COALESCE(NEW.authorized_at, now());
    IF NEW.authorized_by IS NULL THEN RAISE EXCEPTION 'Informe quem autorizou a entrega.'; END IF;
  END IF;
  IF NEW.status = 'entregue' AND OLD.status <> 'entregue' THEN
    NEW.delivered_by := COALESCE(NEW.delivered_by, auth.uid());
    NEW.delivered_at := COALESCE(NEW.delivered_at, now());
    IF NEW.delivered_by IS NULL THEN RAISE EXCEPTION 'Informe quem fez a entrega.'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_validar_entrega ON public.consortium_deliveries;
CREATE TRIGGER t_consortium_validar_entrega BEFORE UPDATE ON public.consortium_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.consortium_validar_entrega();
