
-- 1. Fix mutable search_path on trigger functions
ALTER FUNCTION public.sync_student_status() SET search_path = public;
ALTER FUNCTION public.ensure_single_active_facial_profile() SET search_path = public;

-- 2. Revoke broad EXECUTE (PUBLIC/anon) on functions; keep only what the app needs
REVOKE ALL ON FUNCTION public.admin_list_users() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ensure_single_active_facial_profile() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;

-- 3. Views must enforce the querying user's RLS, not the creator's
ALTER VIEW public.teachers_directory SET (security_invoker = true);
ALTER VIEW public.student_financial_status SET (security_invoker = true);
ALTER VIEW public.admin_financial_stats SET (security_invoker = true);
ALTER VIEW public.student_facial_status SET (security_invoker = true);

-- Teachers need to read the active-instructor directory (staff-only)
DROP POLICY IF EXISTS teachers_staff_read ON public.teachers;
CREATE POLICY teachers_staff_read ON public.teachers
  FOR SELECT TO authenticated
  USING (active AND public.has_role(auth.uid(), 'teacher'::app_role));

-- 4. Enrollment creation restricted to the student themself or their guardian
DROP POLICY IF EXISTS enrollments_self_insert ON public.enrollments;
CREATE POLICY enrollments_self_insert ON public.enrollments
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.user_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.guardian_students gs
      JOIN public.guardians g ON g.id = gs.guardian_id
      WHERE gs.student_id = enrollments.student_id AND g.user_id = auth.uid()
    )
  );
