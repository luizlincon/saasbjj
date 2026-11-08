-- Participantes (fase 4): um aluno ocupa uma cota por grupo, e o grupo respeita o limite de vagas e a situação.

-- Uma cota ativa por aluno em cada grupo (quem desistiu ou foi cancelado libera o lugar).
CREATE UNIQUE INDEX IF NOT EXISTS consortium_members_aluno_uidx
  ON public.consortium_members (group_id, student_id)
  WHERE status NOT IN ('desistente', 'cancelado');

CREATE OR REPLACE FUNCTION public.consortium_validar_participante()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  g public.consortium_groups%ROWTYPE;
  ocupadas integer;
BEGIN
  SELECT * INTO g FROM public.consortium_groups WHERE id = NEW.group_id FOR UPDATE;
  IF g.status IN ('suspenso', 'encerrado') THEN
    RAISE EXCEPTION 'Grupo % não aceita novos participantes (situação: %).', g.code, g.status;
  END IF;
  IF NEW.quota_number > g.max_members THEN
    RAISE EXCEPTION 'A cota % não existe: o grupo tem % vagas.', NEW.quota_number, g.max_members;
  END IF;
  SELECT count(*) INTO ocupadas FROM public.consortium_members
    WHERE group_id = NEW.group_id AND status NOT IN ('desistente', 'cancelado');
  IF ocupadas >= g.max_members THEN
    RAISE EXCEPTION 'O grupo % já está completo (% vagas).', g.code, g.max_members;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_validar_participante ON public.consortium_members;
CREATE TRIGGER t_consortium_validar_participante BEFORE INSERT ON public.consortium_members
  FOR EACH ROW EXECUTE FUNCTION public.consortium_validar_participante();

-- A cota de quem desistiu volta a ficar livre: a unicidade vale só para participantes ativos (o histórico fica).
ALTER TABLE public.consortium_members DROP CONSTRAINT IF EXISTS consortium_members_group_id_quota_number_key;
CREATE UNIQUE INDEX IF NOT EXISTS consortium_members_cota_uidx
  ON public.consortium_members (group_id, quota_number)
  WHERE status NOT IN ('desistente', 'cancelado');
