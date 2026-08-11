
CREATE TYPE public.app_role AS ENUM ('admin','teacher','student');
CREATE TYPE public.student_status AS ENUM ('ativo','inadimplente','suspenso','inativo','cancelado');
CREATE TYPE public.billing_cycle AS ENUM ('mensal','semestral','anual');
CREATE TYPE public.enrollment_status AS ENUM ('pendente','ativa','suspensa','cancelada','encerrada');
CREATE TYPE public.charge_status AS ENUM ('pendente','pago','vencido','cancelado','estornado');
CREATE TYPE public.payment_method AS ENUM ('pix','cartao_credito');
CREATE TYPE public.attendance_source AS ENUM ('facial','manual');
CREATE TYPE public.belt_color AS ENUM ('branca','cinza','amarela','laranja','verde','azul','roxa','marrom','preta','coral','vermelha');

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  phone TEXT,
  cpf TEXT,
  birth_date DATE,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin');
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name',''), NEW.email, NEW.raw_user_meta_data->>'phone')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'student') ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE POLICY "profiles_select_own" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin()) WITH CHECK (id = auth.uid() OR public.is_admin());
CREATE POLICY "profiles_insert_own" ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() OR public.is_admin());
CREATE POLICY "user_roles_select" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

CREATE TABLE public.teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  belt public.belt_color,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teachers TO authenticated;
GRANT SELECT ON public.teachers TO anon;
GRANT ALL ON public.teachers TO service_role;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "teachers_public_read" ON public.teachers FOR SELECT USING (true);
CREATE POLICY "teachers_admin_write" ON public.teachers FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "teachers_update_self" ON public.teachers FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.current_teacher_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.teachers WHERE user_id = auth.uid() LIMIT 1;
$$;

CREATE TABLE public.guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  cpf TEXT,
  birth_date DATE,
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guardians TO authenticated;
GRANT ALL ON public.guardians TO service_role;
ALTER TABLE public.guardians ENABLE ROW LEVEL SECURITY;
CREATE POLICY "guardians_admin_all" ON public.guardians FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "guardians_self" ON public.guardians FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "guardians_self_update" ON public.guardians FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "guardians_self_insert" ON public.guardians FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE TABLE public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  cpf TEXT,
  birth_date DATE NOT NULL,
  is_minor BOOLEAN NOT NULL DEFAULT false,
  address TEXT,
  status public.student_status NOT NULL DEFAULT 'ativo',
  belt public.belt_color NOT NULL DEFAULT 'branca',
  degree SMALLINT NOT NULL DEFAULT 0,
  photo_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.students TO authenticated;
GRANT ALL ON public.students TO service_role;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.guardian_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guardian_id UUID NOT NULL REFERENCES public.guardians(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  relationship TEXT,
  is_payer BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (guardian_id, student_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guardian_students TO authenticated;
GRANT ALL ON public.guardian_students TO service_role;
ALTER TABLE public.guardian_students ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  weekly_frequency SMALLINT,
  unlimited BOOLEAN NOT NULL DEFAULT false,
  features TEXT[] NOT NULL DEFAULT '{}',
  sort_order SMALLINT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.plans TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plans TO authenticated;
GRANT ALL ON public.plans TO service_role;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "plans_public_read" ON public.plans FOR SELECT USING (true);
CREATE POLICY "plans_admin_write" ON public.plans FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE public.plan_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  cycle public.billing_cycle NOT NULL,
  months SMALLINT NOT NULL,
  monthly_amount NUMERIC(10,2) NOT NULL,
  total_amount NUMERIC(10,2) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (plan_id, cycle)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_prices TO authenticated;
GRANT ALL ON public.plan_prices TO service_role;
ALTER TABLE public.plan_prices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "plan_prices_auth_read" ON public.plan_prices FOR SELECT TO authenticated USING (true);
CREATE POLICY "plan_prices_admin_write" ON public.plan_prices FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE public.classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  weekdays SMALLINT[] NOT NULL DEFAULT '{}',
  start_time TIME NOT NULL,
  end_time TIME,
  age_group TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.classes TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.classes TO authenticated;
GRANT ALL ON public.classes TO service_role;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "classes_public_read" ON public.classes FOR SELECT USING (true);
CREATE POLICY "classes_admin_write" ON public.classes FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE public.class_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (class_id, student_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_enrollments TO authenticated;
GRANT ALL ON public.class_enrollments TO service_role;
ALTER TABLE public.class_enrollments ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_view_student(_student_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(),'admin')
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = _student_id AND s.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.guardian_students gs
               JOIN public.guardians g ON g.id = gs.guardian_id
               WHERE gs.student_id = _student_id AND g.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.class_enrollments ce
               JOIN public.classes c ON c.id = ce.class_id
               JOIN public.teachers t ON t.id = c.teacher_id
               WHERE ce.student_id = _student_id AND ce.active AND t.user_id = auth.uid());
$$;

CREATE POLICY "students_view" ON public.students FOR SELECT TO authenticated
  USING (public.can_view_student(id));
CREATE POLICY "students_admin_write" ON public.students FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "students_self_update" ON public.students FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "guardian_students_view" ON public.guardian_students FOR SELECT TO authenticated
  USING (public.can_view_student(student_id));
CREATE POLICY "guardian_students_admin" ON public.guardian_students FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "class_enrollments_view" ON public.class_enrollments FOR SELECT TO authenticated
  USING (public.can_view_student(student_id));
CREATE POLICY "class_enrollments_admin" ON public.class_enrollments FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  payer_guardian_id UUID REFERENCES public.guardians(id) ON DELETE SET NULL,
  plan_id UUID NOT NULL REFERENCES public.plans(id),
  cycle public.billing_cycle NOT NULL DEFAULT 'mensal',
  due_day SMALLINT NOT NULL,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  first_due_date DATE,
  end_date DATE,
  signup_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  monthly_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  status public.enrollment_status NOT NULL DEFAULT 'pendente',
  payment_method public.payment_method,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.enrollments TO authenticated;
GRANT ALL ON public.enrollments TO service_role;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "enrollments_admin" ON public.enrollments FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "enrollments_owner_read" ON public.enrollments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.guardian_students gs JOIN public.guardians g ON g.id = gs.guardian_id
                 WHERE gs.student_id = enrollments.student_id AND g.user_id = auth.uid()));

CREATE TABLE public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  attended_on DATE NOT NULL DEFAULT CURRENT_DATE,
  attended_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source public.attendance_source NOT NULL DEFAULT 'manual',
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (student_id, attended_on)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance TO authenticated;
GRANT ALL ON public.attendance TO service_role;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
CREATE POLICY "attendance_view" ON public.attendance FOR SELECT TO authenticated
  USING (public.can_view_student(student_id));
CREATE POLICY "attendance_staff_write" ON public.attendance FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() OR public.has_role(auth.uid(),'teacher'));
CREATE POLICY "attendance_admin_manage" ON public.attendance FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "attendance_admin_delete" ON public.attendance FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE TABLE public.contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '1.0',
  body TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contracts TO authenticated;
GRANT SELECT ON public.contracts TO anon;
GRANT ALL ON public.contracts TO service_role;
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "contracts_read" ON public.contracts FOR SELECT USING (true);
CREATE POLICY "contracts_admin" ON public.contracts FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE public.contract_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL REFERENCES public.contracts(id),
  enrollment_id UUID REFERENCES public.enrollments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  accepted_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_name TEXT,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip_address TEXT,
  user_agent TEXT
);
GRANT SELECT, INSERT ON public.contract_acceptances TO authenticated;
GRANT ALL ON public.contract_acceptances TO service_role;
ALTER TABLE public.contract_acceptances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "contract_acc_view" ON public.contract_acceptances FOR SELECT TO authenticated
  USING (public.can_view_student(student_id));
CREATE POLICY "contract_acc_insert" ON public.contract_acceptances FOR INSERT TO authenticated
  WITH CHECK (public.can_view_student(student_id));

CREATE TABLE public.asaas_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guardian_id UUID REFERENCES public.guardians(id) ON DELETE CASCADE,
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
  asaas_customer_id TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.asaas_customers TO authenticated;
GRANT ALL ON public.asaas_customers TO service_role;
ALTER TABLE public.asaas_customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "asaas_customers_admin" ON public.asaas_customers FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  asaas_subscription_id TEXT UNIQUE,
  cycle public.billing_cycle NOT NULL,
  value NUMERIC(10,2) NOT NULL,
  next_due_date DATE,
  payment_method public.payment_method,
  status TEXT NOT NULL DEFAULT 'pendente',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.subscriptions TO authenticated;
GRANT ALL ON public.subscriptions TO service_role;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "subscriptions_admin" ON public.subscriptions FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE POLICY "subscriptions_owner" ON public.subscriptions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.enrollments e JOIN public.students s ON s.id = e.student_id
                 WHERE e.id = enrollment_id AND s.user_id = auth.uid()));

CREATE TABLE public.charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  enrollment_id UUID REFERENCES public.enrollments(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  asaas_payment_id TEXT UNIQUE,
  description TEXT,
  amount NUMERIC(10,2) NOT NULL,
  due_date DATE NOT NULL,
  paid_at TIMESTAMPTZ,
  paid_amount NUMERIC(10,2),
  status public.charge_status NOT NULL DEFAULT 'pendente',
  payment_method public.payment_method,
  invoice_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX charges_student_idx ON public.charges(student_id);
CREATE INDEX charges_status_due_idx ON public.charges(status, due_date);
GRANT SELECT ON public.charges TO authenticated;
GRANT ALL ON public.charges TO service_role;
ALTER TABLE public.charges ENABLE ROW LEVEL SECURITY;
CREATE POLICY "charges_admin" ON public.charges FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "charges_owner" ON public.charges FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.guardian_students gs JOIN public.guardians g ON g.id = gs.guardian_id
                 WHERE gs.student_id = charges.student_id AND g.user_id = auth.uid()));

CREATE TABLE public.payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  charge_id UUID REFERENCES public.charges(id) ON DELETE SET NULL,
  asaas_event TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.payment_events TO authenticated;
GRANT ALL ON public.payment_events TO service_role;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "payment_events_admin" ON public.payment_events FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE TABLE public.facial_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL UNIQUE REFERENCES public.students(id) ON DELETE CASCADE,
  descriptor JSONB,
  photo_url TEXT,
  quality_score NUMERIC(5,2),
  consent_given BOOLEAN NOT NULL DEFAULT false,
  consent_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.facial_profiles TO authenticated;
GRANT ALL ON public.facial_profiles TO service_role;
ALTER TABLE public.facial_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "facial_profiles_view" ON public.facial_profiles FOR SELECT TO authenticated
  USING (public.can_view_student(student_id));
CREATE POLICY "facial_profiles_admin" ON public.facial_profiles FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE public.facial_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  recognized BOOLEAN NOT NULL DEFAULT false,
  confidence NUMERIC(5,2),
  device_label TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.facial_events TO authenticated;
GRANT ALL ON public.facial_events TO service_role;
ALTER TABLE public.facial_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "facial_events_staff" ON public.facial_events FOR SELECT TO authenticated
  USING (public.is_admin() OR public.has_role(auth.uid(),'teacher'));
CREATE POLICY "facial_events_insert" ON public.facial_events FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() OR public.has_role(auth.uid(),'teacher'));

CREATE TABLE public.whatsapp_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_templates TO authenticated;
GRANT ALL ON public.whatsapp_templates TO service_role;
ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "wa_templates_staff_read" ON public.whatsapp_templates FOR SELECT TO authenticated
  USING (public.is_admin() OR public.has_role(auth.uid(),'teacher'));
CREATE POLICY "wa_templates_admin" ON public.whatsapp_templates FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE public.whatsapp_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  template_key TEXT,
  phone TEXT,
  message TEXT,
  sent_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.whatsapp_logs TO authenticated;
GRANT ALL ON public.whatsapp_logs TO service_role;
ALTER TABLE public.whatsapp_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "wa_logs_staff_read" ON public.whatsapp_logs FOR SELECT TO authenticated
  USING (public.is_admin() OR public.has_role(auth.uid(),'teacher'));
CREATE POLICY "wa_logs_staff_insert" ON public.whatsapp_logs FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() OR public.has_role(auth.uid(),'teacher'));

CREATE TABLE public.graduation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  belt public.belt_color NOT NULL,
  degree SMALLINT NOT NULL DEFAULT 0,
  graduated_on DATE NOT NULL DEFAULT CURRENT_DATE,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.graduation_history TO authenticated;
GRANT ALL ON public.graduation_history TO service_role;
ALTER TABLE public.graduation_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "graduation_view" ON public.graduation_history FOR SELECT TO authenticated
  USING (public.can_view_student(student_id));
CREATE POLICY "graduation_staff_insert" ON public.graduation_history FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() OR public.has_role(auth.uid(),'teacher'));
CREATE POLICY "graduation_admin" ON public.graduation_history FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "graduation_admin_del" ON public.graduation_history FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE TABLE public.suspensions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  return_date DATE,
  reason TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suspensions TO authenticated;
GRANT ALL ON public.suspensions TO service_role;
ALTER TABLE public.suspensions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "suspensions_admin" ON public.suspensions FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "suspensions_view" ON public.suspensions FOR SELECT TO authenticated
  USING (public.can_view_student(student_id));

CREATE TABLE public.academy_settings (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  name TEXT NOT NULL DEFAULT 'Progressive BJJ',
  logo_url TEXT,
  email TEXT,
  phone TEXT,
  whatsapp TEXT,
  address TEXT,
  opening_hours JSONB NOT NULL DEFAULT '[]',
  closed_days JSONB NOT NULL DEFAULT '[]',
  holidays JSONB NOT NULL DEFAULT '[]',
  due_days SMALLINT[] NOT NULL DEFAULT '{5,10,15,20}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.academy_settings TO anon;
GRANT SELECT, INSERT, UPDATE ON public.academy_settings TO authenticated;
GRANT ALL ON public.academy_settings TO service_role;
ALTER TABLE public.academy_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "academy_settings_read" ON public.academy_settings FOR SELECT USING (true);
CREATE POLICY "academy_settings_admin" ON public.academy_settings FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE public.payment_settings (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  late_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 2,
  daily_interest_percent NUMERIC(5,3) NOT NULL DEFAULT 0.033,
  signup_fee NUMERIC(10,2) NOT NULL DEFAULT 80,
  signup_fee_grace_days SMALLINT NOT NULL DEFAULT 10,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.payment_settings TO authenticated;
GRANT ALL ON public.payment_settings TO service_role;
ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "payment_settings_read" ON public.payment_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "payment_settings_admin" ON public.payment_settings FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TRIGGER t_profiles BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_students BEFORE UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_teachers BEFORE UPDATE ON public.teachers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_guardians BEFORE UPDATE ON public.guardians FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_plans BEFORE UPDATE ON public.plans FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_classes BEFORE UPDATE ON public.classes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_enrollments BEFORE UPDATE ON public.enrollments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_charges BEFORE UPDATE ON public.charges FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_subscriptions BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER t_facial_profiles BEFORE UPDATE ON public.facial_profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.academy_settings (id) VALUES (true);
INSERT INTO public.payment_settings (id) VALUES (true);

INSERT INTO public.plans (code, name, description, weekly_frequency, unlimited, features, sort_order) VALUES
('guerreiro','Checkmat Guerreiro 2x','Ideal para quem está começando e treina duas vezes por semana.',2,false,
 ARRAY['2 treinos por semana','Escolha de 2 horários fixos','Acompanhamento de graduação','Taxa de adesão grátis'],1),
('competidor','Checkmat Competidor 3x','Para quem quer evoluir rápido, com três treinos semanais.',3,false,
 ARRAY['3 treinos por semana','Escolha de 3 horários fixos','Acompanhamento de graduação','Taxa de adesão grátis'],2),
('elite','Checkmat Elite Ilimitado','Treinos ilimitados em todos os horários disponíveis.',NULL,true,
 ARRAY['Treinos ilimitados','Todos os horários disponíveis','Prioridade em eventos e seminários','Taxa de adesão grátis'],3);

INSERT INTO public.plan_prices (plan_id, cycle, months, monthly_amount, total_amount)
SELECT p.id, v.cycle::public.billing_cycle, v.months, v.monthly_amount, v.total_amount
FROM public.plans p
JOIN (VALUES
  ('guerreiro','mensal',1,130,130),
  ('guerreiro','semestral',6,120,720),
  ('guerreiro','anual',12,110,1320),
  ('competidor','mensal',1,150,150),
  ('competidor','semestral',6,145,870),
  ('competidor','anual',12,130,1560),
  ('elite','mensal',1,220,220),
  ('elite','semestral',6,210,1260),
  ('elite','anual',12,190,2280)
) AS v(code, cycle, months, monthly_amount, total_amount) ON v.code = p.code;

INSERT INTO public.whatsapp_templates (key, name, body) VALUES
('lembrete_3_dias','Lembrete 3 dias antes','Olá, {{nome}}. Sua mensalidade do plano {{plano}} vence em {{data}}. Qualquer dúvida é só chamar.'),
('dia_vencimento','Dia do vencimento','Olá, {{nome}}. Hoje é o vencimento da sua mensalidade ({{data}}). Você pode regularizar por aqui: {{link_regularizacao}}'),
('inadimplencia','Inadimplência','Olá, {{nome}}. Identificamos que sua mensalidade está em atraso há {{dias_atraso}} dias. Para evitar a incidência de juros e manter seu acesso à academia, recomendamos regularizar o pagamento o quanto antes.'),
('bloqueio','Bloqueio de acesso','Olá, {{nome}}. Seu acesso à academia está bloqueado por pendência financeira. Regularize por aqui: {{link_regularizacao}}');

INSERT INTO public.contracts (title, version, body) VALUES
('Contrato de Prestação de Serviços — Progressive BJJ','1.0',
'O presente contrato estabelece as condições de prestação de serviços de treinamento de Jiu-Jitsu entre a academia Progressive / Checkmat e o aluno ou seu responsável legal.

1. O aluno declara estar apto fisicamente para a prática de atividades físicas.
2. A mensalidade deverá ser paga na data de vencimento escolhida no ato da matrícula.
3. O atraso no pagamento implica suspensão imediata do acesso às aulas até a regularização.
4. O aluno se compromete a respeitar as regras internas, a etiqueta do tatame e os demais alunos.
5. A academia não se responsabiliza por objetos deixados nas dependências.
6. O cancelamento deve ser solicitado diretamente à administração da academia.
7. O aluno autoriza o uso da sua imagem para fins de controle de acesso por reconhecimento facial, conforme a LGPD, podendo revogar o consentimento a qualquer momento.');
