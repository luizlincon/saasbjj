-- Auditoria do SaaS (varredura de lógica): funções SECURITY DEFINER que ignoravam a academia.
--
-- 1. set_user_role: o administrador de UMA academia podia dar ou tirar papéis de usuários de OUTRA (a função roda como dono
--    da tabela e só olhava o papel de quem chama). Agora o alvo precisa ser membro da mesma academia, e a regra "manter ao
--    menos um administrador" conta só os da própria academia.
-- 2. identify_person: procurava pessoas por CPF/e-mail/telefone em TODAS as academias (revelava que o CPF existe em outra).
-- 3. marcar_aviso_lido: qualquer administrador marcava como lido aviso de outra academia.

CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role app_role, _enable boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _ac UUID := public.academia_atual();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Apenas administradores podem alterar papeis'; END IF;
  IF _user_id = auth.uid() THEN RAISE EXCEPTION 'Nao e permitido alterar o proprio papel'; END IF;
  IF _ac IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.academia_membros m WHERE m.user_id = _user_id AND m.academia_id = _ac
  ) THEN
    RAISE EXCEPTION 'Usuario nao pertence a esta academia';
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'admin_master') AND NOT public.is_admin_master() THEN
    RAISE EXCEPTION 'Apenas o Admin Master pode gerenciar outro Admin Master';
  END IF;
  IF _role IN ('admin', 'admin_master') AND NOT public.is_admin_master() THEN
    RAISE EXCEPTION 'Apenas o Admin Master pode dar ou tirar o acesso de administracao';
  END IF;

  IF _enable THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role) ON CONFLICT DO NOTHING;
    -- Professor novo começa com as permissões de professor (cadastro facial fica a critério da administração).
    IF _role = 'teacher' THEN
      INSERT INTO public.colaborador_permissoes (user_id, permissao)
      SELECT _user_id, p FROM unnest(ARRAY['alunos_ver', 'chamada', 'terminal', 'graduar']) AS p
      ON CONFLICT DO NOTHING;
    END IF;
  ELSE
    IF _role IN ('admin', 'admin_master') AND
       (SELECT count(DISTINCT ur.user_id) FROM public.user_roles ur
          JOIN public.academia_membros m ON m.user_id = ur.user_id AND m.academia_id = _ac
         WHERE ur.role IN ('admin', 'admin_master') AND ur.user_id <> _user_id) = 0 THEN
      RAISE EXCEPTION 'E necessario manter ao menos um administrador ativo nesta academia';
    END IF;
    DELETE FROM public.user_roles WHERE user_id = _user_id AND role = _role;
    IF _role = 'teacher' THEN
      DELETE FROM public.colaborador_permissoes WHERE user_id = _user_id;
    END IF;
  END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.identify_person(
    _cpf TEXT DEFAULT NULL,
    _email TEXT DEFAULT NULL,
    _full_name TEXT DEFAULT NULL,
    _phone TEXT DEFAULT NULL
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    found_id UUID;
    _ac UUID := public.academia_atual();
BEGIN
    IF _ac IS NULL THEN RETURN NULL; END IF;

    IF _cpf IS NOT NULL THEN
        SELECT id INTO found_id FROM public.people WHERE cpf = _cpf AND academia_id = _ac LIMIT 1;
        IF found_id IS NOT NULL THEN RETURN found_id; END IF;
    END IF;

    IF _email IS NOT NULL AND _full_name IS NOT NULL THEN
        SELECT id INTO found_id FROM public.people
        WHERE email = _email AND lower(full_name) = lower(_full_name) AND academia_id = _ac
        LIMIT 1;
        IF found_id IS NOT NULL THEN RETURN found_id; END IF;
    END IF;

    IF _phone IS NOT NULL AND _full_name IS NOT NULL THEN
        SELECT id INTO found_id FROM public.people
        WHERE phone = _phone AND lower(full_name) = lower(_full_name) AND academia_id = _ac
        LIMIT 1;
        IF found_id IS NOT NULL THEN RETURN found_id; END IF;
    END IF;

    RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.marcar_aviso_lido(_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.notificacoes
  SET status = 'lida', lida_em = now()
  WHERE id = _id
    AND canal = 'painel'
    AND academia_id = public.academia_atual()
    AND (teacher_id = public.current_teacher_id() OR public.is_admin());
$$;
