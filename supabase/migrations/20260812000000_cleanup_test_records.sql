-- FASE 4.8: RESOLUÇÃO ADMINISTRATIVA DE IDENTIDADE KIDS
-- Exclusão autorizada de registros de teste Heitor Caldas

BEGIN;

-- IDs dos registros de teste
DO $$
DECLARE
    st1_id uuid := '87d4acbf-4a6c-4064-adf5-8f5b9132a221';
    st2_id uuid := '75032377-7592-4a36-a45a-c632d5da25f2';
    admin_id uuid := '3ed066f6-f447-4293-85d2-e68336d15cbc';
BEGIN
    -- Registrar logs (bypass RLS via migração)
    INSERT INTO public.identity_resolution_logs (admin_user_id, student_id, decision, reason)
    VALUES (admin_id, st1_id, 'different_person', 'Exclusão administrativa autorizada de registro de teste (Heitor 1).');

    INSERT INTO public.identity_resolution_logs (admin_user_id, student_id, decision, reason)
    VALUES (admin_id, st2_id, 'different_person', 'Exclusão administrativa autorizada de registro de teste (Heitor 2).');

    -- Remover dependências internas
    DELETE FROM public.guardian_students WHERE student_id IN (st1_id, st2_id);

    -- Remover alunos de teste
    DELETE FROM public.students WHERE id IN (st1_id, st2_id);
END $$;

COMMIT;
