-- Achado na varredura de 2026-11-18: em produção o público SEM LOGIN ainda executa duas funções que a migration
-- 20261110... deveria ter fechado (uma grant posterior devolveu o acesso ao anon):
--   identify_person(_cpf, _email, _full_name, _phone): devolve o UUID interno da pessoa para um CPF/e-mail/telefone,
--     ou seja, qualquer um consegue descobrir se um CPF é cliente da academia (sem limite de tentativas);
--   admin_exists(): revela se já existe administrador.
-- O portal só chama as duas com o cliente de serviço ou logado; ninguém precisa delas sem login.
-- (is_admin, is_admin_master, has_role, current_teacher_id e can_view_student ficam como estão: as políticas de RLS as usam
--  e devolvem false/null para o público.)
REVOKE EXECUTE ON FUNCTION public.identify_person(text, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_exists() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.identify_person(text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_exists() TO authenticated, service_role;
