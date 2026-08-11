-- Remover o índice único que trata (nome, data de nascimento) como identidade absoluta
DROP INDEX IF EXISTS public.students_identity_uidx;