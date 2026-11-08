-- O formulario de graduacao nao informava `awarded_by`; o historico ficava sem saber quem graduou. Preenche com o
-- usuario logado quando o campo vem vazio (graduacao em massa, que usa a chave de servico, informa o proprio valor).
CREATE OR REPLACE FUNCTION public.set_graduation_awarded_by()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.awarded_by IS NULL THEN NEW.awarded_by := auth.uid(); END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_graduation_awarded_by() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS graduations_set_awarded_by ON public.graduations;
CREATE TRIGGER graduations_set_awarded_by
  BEFORE INSERT ON public.graduations
  FOR EACH ROW EXECUTE FUNCTION public.set_graduation_awarded_by();
