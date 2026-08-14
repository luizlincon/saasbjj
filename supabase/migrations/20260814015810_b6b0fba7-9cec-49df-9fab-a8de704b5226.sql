-- 1) Enrollments: remove client-side self-insert (all enrollment writes happen server-side)
DROP POLICY IF EXISTS "enrollments_self_insert" ON public.enrollments;

-- 2) Guardian <-> student links: remove self-claim of "inativo" students
DROP POLICY IF EXISTS "guardian_students_self_insert" ON public.guardian_students;

-- 3) Family relationships: only admins may create links directly;
--    server-side flows use the service role and are unaffected.
DROP POLICY IF EXISTS "family_insert_parent_or_admin" ON public.family_relationships;
CREATE POLICY "family_insert_admin_only"
ON public.family_relationships
FOR INSERT
TO authenticated
WITH CHECK (public.is_admin());

-- Hardening: guarantee the enrollment pricing trigger is always active
DROP TRIGGER IF EXISTS t_enrollments_pricing ON public.enrollments;
CREATE TRIGGER t_enrollments_pricing
BEFORE INSERT ON public.enrollments
FOR EACH ROW EXECUTE FUNCTION public.enforce_enrollment_pricing();