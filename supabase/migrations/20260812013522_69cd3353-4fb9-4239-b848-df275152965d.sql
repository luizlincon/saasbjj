-- FASE 4.8: LIMPEZA ADMINISTRATIVA DEFINITIVA
-- Remoção de logs e registros de teste

DO $$
DECLARE
    st1_id uuid := '87d4acbf-4a6c-4064-adf5-8f5b9132a221';
    st2_id uuid := '75032377-7592-4a36-a45a-c632d5da25f2';
BEGIN
    -- Remover logs vinculados aos registros de teste (para evitar violação de FK no delete do student)
    DELETE FROM public.identity_resolution_logs WHERE student_id IN (st1_id, st2_id);

    -- Remover dependências de papéis (guardian_students)
    DELETE FROM public.guardian_students WHERE student_id IN (st1_id, st2_id);

    -- Remover alunos de teste
    DELETE FROM public.students WHERE id IN (st1_id, st2_id);
END $$;