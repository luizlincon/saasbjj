
BEGIN;

-- 1. Remove legacy RPC
DROP FUNCTION IF EXISTS public.create_minor_student(_full_name text, _birth_date date, _cpf text, _phone text, _email text, _guardian_id uuid);

-- 2. Hardening Students
ALTER TABLE public.students 
    ALTER COLUMN people_id SET NOT NULL;

ALTER TABLE public.students 
    ADD CONSTRAINT students_people_id_unique UNIQUE (people_id);

-- 3. Hardening Guardians
ALTER TABLE public.guardians 
    ALTER COLUMN people_id SET NOT NULL;

ALTER TABLE public.guardians 
    ADD CONSTRAINT guardians_people_id_unique UNIQUE (people_id);

-- 4. Unique User Identity in People
CREATE UNIQUE INDEX people_user_id_unique_idx 
ON public.people (user_id) 
WHERE user_id IS NOT NULL;

COMMIT;
