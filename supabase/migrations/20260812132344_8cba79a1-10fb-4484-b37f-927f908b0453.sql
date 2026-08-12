-- CLASSES: restrict anonymous access to active classes and hide teacher assignment
DROP POLICY IF EXISTS classes_public_read ON public.classes;

CREATE POLICY classes_anon_read_active ON public.classes
  FOR SELECT TO anon
  USING (active);

CREATE POLICY classes_auth_read ON public.classes
  FOR SELECT TO authenticated
  USING (true);

REVOKE SELECT ON public.classes FROM anon;
GRANT SELECT (id, name, weekdays, start_time, end_time, age_group, active) ON public.classes TO anon;
GRANT SELECT ON public.classes TO authenticated;

-- PLANS: anonymous can only read active plans (needed by the public enrollment wizard)
DROP POLICY IF EXISTS plans_public_read ON public.plans;

CREATE POLICY plans_anon_read_active ON public.plans
  FOR SELECT TO anon
  USING (active);

CREATE POLICY plans_auth_read ON public.plans
  FOR SELECT TO authenticated
  USING (active OR is_admin());

-- ASAAS CUSTOMERS: no anonymous access; owners (student/guardian) may read their own row
REVOKE ALL ON public.asaas_customers FROM anon;

CREATE POLICY asaas_customers_owner_read ON public.asaas_customers
  FOR SELECT TO authenticated
  USING (
    (student_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = asaas_customers.student_id AND s.user_id = auth.uid()
    ))
    OR
    (guardian_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.guardians g
      WHERE g.id = asaas_customers.guardian_id AND g.user_id = auth.uid()
    ))
  );
