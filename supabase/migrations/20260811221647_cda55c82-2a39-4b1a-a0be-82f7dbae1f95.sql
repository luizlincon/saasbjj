ALTER TABLE public.students ADD COLUMN IF NOT EXISTS people_id uuid NULL;
ALTER TABLE public.guardians ADD COLUMN IF NOT EXISTS people_id uuid NULL;

ALTER TABLE public.students
  ADD CONSTRAINT students_people_id_fkey
  FOREIGN KEY (people_id) REFERENCES public.people(id) ON DELETE RESTRICT;

ALTER TABLE public.guardians
  ADD CONSTRAINT guardians_people_id_fkey
  FOREIGN KEY (people_id) REFERENCES public.people(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS students_people_id_idx ON public.students(people_id);
CREATE INDEX IF NOT EXISTS guardians_people_id_idx ON public.guardians(people_id);