-- 1) has_role: só permite consultar os próprios papéis (ou qualquer um, se admin)
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN _user_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'admin')
    THEN EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    ELSE false
  END;
$$;

-- 2) claim_initial_admin: corrige UPDATE inválido e marca o código como usado
CREATE OR REPLACE FUNCTION public.claim_initial_admin(_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _row_id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Autenticacao obrigatoria'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    RAISE EXCEPTION 'Ja existe um administrador ativo';
  END IF;
  SELECT id INTO _row_id FROM public.admin_bootstrap
   WHERE used_at IS NULL
     AND code_hash = encode(sha256(convert_to(coalesce(_code,''), 'utf8')), 'hex')
   LIMIT 1;
  IF _row_id IS NULL THEN RAISE EXCEPTION 'Codigo de ativacao invalido'; END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'admin') ON CONFLICT DO NOTHING;
  UPDATE public.admin_bootstrap SET used_at = now(), used_by = _uid WHERE id = _row_id;
  RETURN true;
END $$;

-- 3) students: insert direto apenas para o próprio usuário
DROP POLICY IF EXISTS students_self_insert ON public.students;
CREATE POLICY students_self_insert ON public.students
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- 4) menores de idade: criados por função controlada, sempre vinculados ao responsável do usuário
CREATE OR REPLACE FUNCTION public.create_minor_student(
  _full_name text,
  _birth_date date,
  _cpf text,
  _phone text,
  _email text,
  _guardian_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _student_id uuid; _cpf_clean text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Autenticacao obrigatoria'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.guardians g WHERE g.id = _guardian_id AND g.user_id = _uid) THEN
    RAISE EXCEPTION 'Responsavel invalido para este usuario';
  END IF;
  IF _birth_date IS NULL OR _birth_date > current_date THEN
    RAISE EXCEPTION 'Data de nascimento invalida';
  END IF;
  IF age(current_date, _birth_date) >= interval '18 years' THEN
    RAISE EXCEPTION 'Aluno maior de idade deve possuir conta propria';
  END IF;
  IF coalesce(trim(_full_name),'') = '' THEN RAISE EXCEPTION 'Nome obrigatorio'; END IF;

  _cpf_clean := nullif(regexp_replace(coalesce(_cpf,''), '\D', '', 'g'), '');
  IF _cpf_clean IS NOT NULL AND NOT public.is_valid_cpf(_cpf_clean) THEN
    RAISE EXCEPTION 'CPF invalido';
  END IF;

  INSERT INTO public.students (user_id, full_name, birth_date, cpf, phone, email, is_minor, status)
  VALUES (NULL, trim(_full_name), _birth_date, _cpf_clean,
          nullif(regexp_replace(coalesce(_phone,''), '\D', '', 'g'), ''),
          nullif(trim(coalesce(_email,'')), ''), true, 'ativo')
  RETURNING id INTO _student_id;

  INSERT INTO public.guardian_students (guardian_id, student_id, is_payer)
  VALUES (_guardian_id, _student_id, true)
  ON CONFLICT DO NOTHING;

  RETURN _student_id;
END $$;

REVOKE ALL ON FUNCTION public.create_minor_student(text, date, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_minor_student(text, date, text, text, text, uuid) TO authenticated;

-- 5) reforça: nenhuma funcao SECURITY DEFINER exposta a visitantes nao autenticados
REVOKE ALL ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_initial_admin(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_exists() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_users() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_user_role(uuid, app_role, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_view_student(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_teacher_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_valid_cpf(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_initial_admin(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_exists() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, app_role, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_student(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_teacher_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;