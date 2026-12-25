-- P0 senha inicial (2026-12-24): must_change_password não pode ser limpo pelo navegador.
-- A limpeza legítima é pela server function confirmarTrocaDeSenhaFn (service role, auth.uid() nulo).
-- Usuário autenticado que tenta mudar a própria flag (ou a academia do perfil) direto via PostgREST é barrado.
-- RESET FORÇADO PENDENTE (não executado aqui): contas criadas com senha inicial = CPF que ainda não trocaram
-- (profiles.must_change_password = true) continuam com a senha conhecida até trocarem. Antes de abrir para
-- academias pagantes, o dono deve forçar a troca/reset dessas contas e avisar pelo WhatsApp do cadastro.
CREATE OR REPLACE FUNCTION public.proteger_perfil_sensivel()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.eh_dono_saas() THEN
    IF NEW.must_change_password IS DISTINCT FROM OLD.must_change_password THEN
      RAISE EXCEPTION 'must_change_password só muda pelo servidor' USING ERRCODE = '42501';
    END IF;
    IF NEW.academia_id IS DISTINCT FROM OLD.academia_id THEN
      RAISE EXCEPTION 'academia_id do perfil só muda pelo servidor' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS proteger_perfil_sensivel ON public.profiles;
CREATE TRIGGER proteger_perfil_sensivel
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.proteger_perfil_sensivel();
