-- Histórico de graduações (faixas e graus)
CREATE TABLE public.graduations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  belt public.belt_color NOT NULL,
  degree SMALLINT NOT NULL DEFAULT 0,
  graduated_on DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  awarded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX graduations_student_idx ON public.graduations(student_id, graduated_on DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.graduations TO authenticated;
GRANT ALL ON public.graduations TO service_role;

ALTER TABLE public.graduations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "graduations_view" ON public.graduations FOR SELECT TO authenticated
  USING (public.can_view_student(student_id));

CREATE POLICY "graduations_staff_insert" ON public.graduations FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() OR public.has_role(auth.uid(),'teacher'));

CREATE POLICY "graduations_admin_update" ON public.graduations FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "graduations_admin_delete" ON public.graduations FOR DELETE TO authenticated
  USING (public.is_admin());