-- ============ 1. GRADUACAO: fonte oficial = graduations ============
DROP TABLE IF EXISTS public.graduation_history;

-- ============ 2. VALIDACAO DE CPF ============
CREATE OR REPLACE FUNCTION public.is_valid_cpf(_cpf text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE d text; s int; i int; d1 int; d2 int;
BEGIN
  IF _cpf IS NULL THEN RETURN true; END IF;
  d := regexp_replace(_cpf, '\D', '', 'g');
  IF length(d) <> 11 THEN RETURN false; END IF;
  IF d ~ '^(\d)\1{10}$' THEN RETURN false; END IF;
  s := 0;
  FOR i IN 1..9 LOOP s := s + substr(d, i, 1)::int * (11 - i); END LOOP;
  d1 := 11 - (s % 11); IF d1 >= 10 THEN d1 := 0; END IF;
  s := 0;
  FOR i IN 1..10 LOOP s := s + substr(d, i, 1)::int * (12 - i); END LOOP;
  d2 := 11 - (s % 11); IF d2 >= 10 THEN d2 := 0; END IF;
  RETURN d1 = substr(d, 10, 1)::int AND d2 = substr(d, 11, 1)::int;
END $$;

CREATE OR REPLACE FUNCTION public.normalize_cpf()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.cpf IS NOT NULL THEN
    NEW.cpf := nullif(regexp_replace(NEW.cpf, '\D', '', 'g'), '');
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER t_students_cpf BEFORE INSERT OR UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.normalize_cpf();
CREATE TRIGGER t_guardians_cpf BEFORE INSERT OR UPDATE ON public.guardians
  FOR EACH ROW EXECUTE FUNCTION public.normalize_cpf();
CREATE TRIGGER t_profiles_cpf BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.normalize_cpf();

ALTER TABLE public.students  ADD CONSTRAINT students_cpf_valid  CHECK (public.is_valid_cpf(cpf)) NOT VALID;
ALTER TABLE public.guardians ADD CONSTRAINT guardians_cpf_valid CHECK (public.is_valid_cpf(cpf)) NOT VALID;

-- ============ 3. UNICIDADE / ANTIDUPLICACAO ============
CREATE UNIQUE INDEX IF NOT EXISTS guardians_user_id_uidx ON public.guardians (user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS guardians_cpf_uidx     ON public.guardians (cpf)     WHERE cpf IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS students_user_id_uidx  ON public.students (user_id)  WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS students_cpf_uidx      ON public.students (cpf)      WHERE cpf IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS students_identity_uidx ON public.students (lower(full_name), birth_date);
CREATE UNIQUE INDEX IF NOT EXISTS guardian_students_uidx ON public.guardian_students (guardian_id, student_id);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_cpf_uidx      ON public.profiles (cpf) WHERE cpf IS NOT NULL;

-- ============ 4. PROVISIONAMENTO SEGURO DO PRIMEIRO ADMIN ============
CREATE TABLE public.admin_bootstrap (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  code_hash text NOT NULL,
  used_at timestamptz,
  used_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.admin_bootstrap TO service_role;
ALTER TABLE public.admin_bootstrap ENABLE ROW LEVEL SECURITY;
-- sem policies: nenhuma leitura/escrita direta por anon ou authenticated

INSERT INTO public.admin_bootstrap (id, code_hash)
VALUES (true, '8cf2028e93542a47795aaef35a4b9be84387d74aead77f98c2c565fa3df4770e');

CREATE OR REPLACE FUNCTION public.admin_exists()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin');
$$;
REVOKE EXECUTE ON FUNCTION public.admin_exists() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_exists() TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_initial_admin(_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _ok boolean;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Autenticacao obrigatoria'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    RAISE EXCEPTION 'Ja existe um administrador ativo';
  END IF;
  SELECT true INTO _ok FROM public.admin_bootstrap
   WHERE used_at IS NULL
     AND code_hash = encode(sha256(convert_to(coalesce(_code,''), 'utf8')), 'hex');
  IF _ok IS NOT TRUE THEN RAISE EXCEPTION 'Codigo de ativacao invalido'; END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'admin') ON CONFLICT DO NOTHING;
  UPDATE public.admin_bootstrap SET used_at = now(), used_by = _uid WHERE id;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_initial_admin(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.claim_initial_admin(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role app_role, _enable boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Apenas administradores podem alterar papeis'; END IF;
  IF _user_id = auth.uid() THEN RAISE EXCEPTION 'Nao e permitido alterar o proprio papel'; END IF;
  IF _enable THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role) ON CONFLICT DO NOTHING;
  ELSE
    IF _role = 'admin' AND (SELECT count(*) FROM public.user_roles WHERE role = 'admin') <= 1 THEN
      RAISE EXCEPTION 'E necessario manter ao menos um administrador';
    END IF;
    DELETE FROM public.user_roles WHERE user_id = _user_id AND role = _role;
  END IF;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_user_role(uuid, app_role, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, app_role, boolean) TO authenticated;

-- listagem de usuarios para o admin (sem expor dados a nao-admins)
CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE (user_id uuid, full_name text, email text, phone text, roles app_role[], created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.email, p.phone,
         coalesce(array_agg(ur.role ORDER BY ur.role) FILTER (WHERE ur.role IS NOT NULL), '{}'::app_role[]),
         p.created_at
    FROM public.profiles p
    LEFT JOIN public.user_roles ur ON ur.user_id = p.id
   WHERE public.is_admin()
   GROUP BY p.id
   ORDER BY p.created_at DESC;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_list_users() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;

-- ============ 5. RLS: PROFESSORES ============
DROP POLICY IF EXISTS teachers_public_read ON public.teachers;
CREATE POLICY teachers_read_self_or_admin ON public.teachers
  FOR SELECT TO authenticated
  USING (public.is_admin() OR user_id = auth.uid());
REVOKE SELECT ON public.teachers FROM anon;

CREATE OR REPLACE VIEW public.teachers_directory AS
  SELECT id, full_name, belt, active FROM public.teachers WHERE active;
GRANT SELECT ON public.teachers_directory TO anon, authenticated;

-- ============ 6. RLS: CONFIGURACOES / CONTRATOS / PRECOS ============
DROP POLICY IF EXISTS academy_settings_read ON public.academy_settings;
CREATE POLICY academy_settings_read_auth ON public.academy_settings
  FOR SELECT TO authenticated USING (true);
REVOKE SELECT ON public.academy_settings FROM anon;

DROP POLICY IF EXISTS payment_settings_read ON public.payment_settings;
REVOKE SELECT ON public.payment_settings FROM anon;

DROP POLICY IF EXISTS contracts_read ON public.contracts;
CREATE POLICY contracts_read_auth ON public.contracts
  FOR SELECT TO authenticated USING (active OR public.is_admin());
REVOKE SELECT ON public.contracts FROM anon;

DROP POLICY IF EXISTS plan_prices_auth_read ON public.plan_prices;
CREATE POLICY plan_prices_read_auth ON public.plan_prices
  FOR SELECT TO authenticated USING (active OR public.is_admin());
REVOKE SELECT ON public.plan_prices FROM anon;

-- ============ 7. SITUACAO FINANCEIRA SEM VALORES (professores) ============
CREATE OR REPLACE VIEW public.student_financial_status AS
  SELECT s.id AS student_id,
         s.full_name,
         s.status,
         count(c.id) FILTER (WHERE c.status IN ('pendente','vencido') AND c.due_date < current_date) AS overdue_count,
         coalesce(max(current_date - c.due_date) FILTER (WHERE c.status IN ('pendente','vencido') AND c.due_date < current_date), 0) AS max_days_late
    FROM public.students s
    LEFT JOIN public.charges c ON c.student_id = s.id
   WHERE public.is_admin()
      OR public.has_role(auth.uid(), 'teacher')
      OR public.can_view_student(s.id)
   GROUP BY s.id, s.full_name, s.status;
GRANT SELECT ON public.student_financial_status TO authenticated;

-- ============ 8. MATRICULA: PRECO DEFINIDO PELO BANCO ============
CREATE OR REPLACE FUNCTION public.enforce_enrollment_pricing()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _monthly numeric; _fee numeric; _grace int; _first date;
BEGIN
  IF public.is_admin() THEN RETURN NEW; END IF;
  SELECT monthly_amount INTO _monthly FROM public.plan_prices
   WHERE plan_id = NEW.plan_id AND cycle = NEW.cycle AND active LIMIT 1;
  IF _monthly IS NULL THEN RAISE EXCEPTION 'Plano ou ciclo indisponivel'; END IF;
  SELECT signup_fee, signup_fee_grace_days INTO _fee, _grace FROM public.payment_settings LIMIT 1;
  _first := coalesce(NEW.first_due_date, NEW.start_date, current_date);
  NEW.monthly_amount := _monthly;
  NEW.signup_fee := CASE WHEN (_first - current_date) > coalesce(_grace, 10) THEN coalesce(_fee, 0) ELSE 0 END;
  NEW.status := 'pendente';
  RETURN NEW;
END $$;

CREATE TRIGGER t_enrollments_pricing BEFORE INSERT ON public.enrollments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_enrollment_pricing();

-- ============ 9. PRESENCA IDEMPOTENTE ============
-- indice unico (student_id, attended_on) ja existe; garantia explicita:
CREATE UNIQUE INDEX IF NOT EXISTS attendance_student_day_uidx ON public.attendance (student_id, attended_on);