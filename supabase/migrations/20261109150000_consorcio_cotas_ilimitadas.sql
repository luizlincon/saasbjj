-- Cotas ilimitadas: o grupo pode não ter limite de vagas (max_members NULL) e o mesmo aluno pode ter várias cotas.
ALTER TABLE public.consortium_groups ALTER COLUMN max_members DROP NOT NULL;
ALTER TABLE public.consortium_groups DROP CONSTRAINT IF EXISTS consortium_groups_max_members_check;
ALTER TABLE public.consortium_groups ADD CONSTRAINT consortium_groups_max_members_check
  CHECK (max_members IS NULL OR max_members BETWEEN 1 AND 500);

-- Um aluno pode comprar mais de uma cota no mesmo grupo.
DROP INDEX IF EXISTS public.consortium_members_aluno_uidx;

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
  IF g.max_members IS NOT NULL THEN
    IF NEW.quota_number > g.max_members THEN
      RAISE EXCEPTION 'A cota % não existe: o grupo tem % vagas.', NEW.quota_number, g.max_members;
    END IF;
    SELECT count(*) INTO ocupadas FROM public.consortium_members
      WHERE group_id = NEW.group_id AND status NOT IN ('desistente', 'cancelado');
    IF ocupadas >= g.max_members THEN
      RAISE EXCEPTION 'O grupo % já está completo (% vagas).', g.code, g.max_members;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
