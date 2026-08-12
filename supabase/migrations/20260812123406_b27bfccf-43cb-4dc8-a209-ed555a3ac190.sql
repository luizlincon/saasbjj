ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.account_provisioning (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  people_id uuid REFERENCES public.people(id) ON DELETE SET NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  charge_id uuid REFERENCES public.charges(id) ON DELETE SET NULL,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'pendente',
  attempts integer NOT NULL DEFAULT 0,
  user_id uuid,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS account_provisioning_people_uidx
  ON public.account_provisioning(people_id) WHERE people_id IS NOT NULL;

GRANT SELECT ON public.account_provisioning TO authenticated;
GRANT ALL ON public.account_provisioning TO service_role;

ALTER TABLE public.account_provisioning ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins podem ver provisionamentos"
ON public.account_provisioning FOR SELECT TO authenticated
USING (public.is_admin());

CREATE TRIGGER t_account_provisioning
BEFORE UPDATE ON public.account_provisioning
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();