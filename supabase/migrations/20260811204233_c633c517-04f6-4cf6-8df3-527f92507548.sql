DROP POLICY IF EXISTS guardian_students_self_insert ON public.guardian_students;

CREATE POLICY guardian_students_self_insert
ON public.guardian_students
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.guardians g
    WHERE g.id = guardian_students.guardian_id
      AND g.user_id = auth.uid()
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.guardian_students gs
    WHERE gs.student_id = guardian_students.student_id
  )
  AND EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = guardian_students.student_id
      AND s.status = 'inativo'::student_status
  )
);