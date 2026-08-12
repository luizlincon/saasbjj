-- Migration: Identity Resolution Logs
CREATE TABLE public.identity_resolution_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_user_id uuid REFERENCES auth.users(id) NOT NULL,
    student_id uuid REFERENCES public.students(id) NOT NULL,
    people_id_old uuid REFERENCES public.people(id),
    people_id_new uuid REFERENCES public.people(id),
    decision text NOT NULL CHECK (decision IN ('same_person', 'different_person', 'keep_pending')),
    reason text,
    created_at timestamptz DEFAULT now()
);

GRANT SELECT, INSERT ON public.identity_resolution_logs TO authenticated;
GRANT ALL ON public.identity_resolution_logs TO service_role;

ALTER TABLE public.identity_resolution_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view resolution logs"
ON public.identity_resolution_logs
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'admin_master'));
