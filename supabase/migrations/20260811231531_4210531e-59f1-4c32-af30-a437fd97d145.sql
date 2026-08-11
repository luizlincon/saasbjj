UPDATE public.people
SET user_id = '3ed066f6-f447-4293-85d2-e68336d15cbc'::uuid
WHERE id = '19dc2586-2240-4e58-b01f-89f1b9a82115'::uuid
  AND user_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.people p2
    WHERE p2.user_id = '3ed066f6-f447-4293-85d2-e68336d15cbc'::uuid
  );