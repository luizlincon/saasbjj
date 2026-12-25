-- O GoTrue (admin createUser) INSERE o usuário com app_metadata padrão e só grava o `app_metadata`
-- enviado (aqui, `academia_id`) numa atualização logo depois. O gatilho antigo, que lia a academia
-- no INSERT, recusava todo usuário criado pelo servidor quando existe mais de uma academia
-- ("academia_obrigatoria"). Agora:
--   * INSERT: sem academia conhecida o usuário nasce "sem academia" (não acessa nada: RLS isola por
--     academia) em vez de falhar;
--   * UPDATE de raw_app_meta_data: quando o servidor define `academia_id`, o usuário entra na academia.
-- `app_metadata` só o servidor escreve (service role); `user_metadata` nunca vale.

CREATE OR REPLACE FUNCTION public.provisionar_usuario_na_academia(_user_id uuid, _ac uuid, _email text, _meta jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.academia_membros (academia_id, user_id) VALUES (_ac, _user_id) ON CONFLICT DO NOTHING;
  INSERT INTO public.profiles (id, full_name, email, phone, academia_id)
  VALUES (_user_id, COALESCE(_meta->>'full_name',''), _email, _meta->>'phone', _ac)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, 'student') ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.provisionar_usuario_na_academia(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _ac UUID;
BEGIN
  BEGIN
    _ac := NULLIF(NEW.raw_app_meta_data ->> 'academia_id', '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    _ac := NULL;
  END;
  IF _ac IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academias WHERE id = _ac) THEN
    RAISE EXCEPTION 'academia_inexistente';
  END IF;
  _ac := COALESCE(_ac, public.academia_unica());
  IF _ac IS NULL THEN
    RETURN NEW; -- sem academia ainda: o servidor a define em seguida (app_metadata)
  END IF;
  PERFORM public.provisionar_usuario_na_academia(NEW.id, _ac, NEW.email, NEW.raw_user_meta_data);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.usuario_recebeu_academia()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _ac UUID;
BEGIN
  BEGIN
    _ac := NULLIF(NEW.raw_app_meta_data ->> 'academia_id', '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN NEW;
  END;
  IF _ac IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.academias WHERE id = _ac) THEN
    RAISE EXCEPTION 'academia_inexistente';
  END IF;
  -- Só provisiona quem ainda não pertence a nenhuma academia (nunca move usuário entre academias).
  IF NOT EXISTS (SELECT 1 FROM public.academia_membros WHERE user_id = NEW.id) THEN
    PERFORM public.provisionar_usuario_na_academia(NEW.id, _ac, NEW.email, NEW.raw_user_meta_data);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_academia_definida ON auth.users;
CREATE TRIGGER on_auth_user_academia_definida
  AFTER UPDATE OF raw_app_meta_data ON auth.users
  FOR EACH ROW
  WHEN (NEW.raw_app_meta_data ->> 'academia_id' IS NOT NULL)
  EXECUTE FUNCTION public.usuario_recebeu_academia();
