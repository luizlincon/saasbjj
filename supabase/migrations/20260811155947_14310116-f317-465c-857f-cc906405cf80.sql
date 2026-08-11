
CREATE POLICY "students_self_insert" ON public.students FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR user_id IS NULL);

CREATE POLICY "guardian_students_self_insert" ON public.guardian_students FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.guardians g WHERE g.id = guardian_id AND g.user_id = auth.uid()));

CREATE POLICY "class_enrollments_self_insert" ON public.class_enrollments FOR INSERT TO authenticated
  WITH CHECK (public.can_view_student(student_id));

CREATE POLICY "enrollments_self_insert" ON public.enrollments FOR INSERT TO authenticated
  WITH CHECK (public.can_view_student(student_id));

CREATE POLICY "facial_profiles_self_insert" ON public.facial_profiles FOR INSERT TO authenticated
  WITH CHECK (public.can_view_student(student_id));
