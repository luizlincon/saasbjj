-- Professor registra a graduacao (policy graduations_staff_insert), mas so a administracao pode alterar `students`
-- (students_admin_write). O formulario gravava o historico e a atualizacao da faixa do aluno era filtrada pela RLS
-- sem erro: historico e faixa ficavam diferentes. O gatilho abaixo atualiza o aluno a partir da graduacao gravada.
-- Graduacao com data anterior a uma ja existente (registro de historico) nao mexe na faixa atual.
CREATE OR REPLACE FUNCTION public.sync_student_belt_from_graduation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.graduations g
    WHERE g.student_id = NEW.student_id AND g.id <> NEW.id AND g.graduated_on > NEW.graduated_on
  ) THEN
    UPDATE public.students SET belt = NEW.belt, degree = NEW.degree WHERE id = NEW.student_id;
  END IF;
  RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION public.sync_student_belt_from_graduation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS graduations_sync_student_belt ON public.graduations;
CREATE TRIGGER graduations_sync_student_belt
  AFTER INSERT ON public.graduations
  FOR EACH ROW EXECUTE FUNCTION public.sync_student_belt_from_graduation();
