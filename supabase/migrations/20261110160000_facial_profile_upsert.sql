-- Recadastrar o rosto de quem já tem perfil falhava com "ON CONFLICT DO UPDATE command cannot affect row a second time".
-- Causa: o gatilho que garante "um perfil ativo por aluno" rodava também no INSERT do upsert e atualizava a linha
-- existente antes de o próprio upsert atualizá-la. `student_id` já é UNIQUE (só existe um perfil por aluno), então o
-- gatilho só precisa agir em UPDATE (e, por segurança, nunca na própria linha).
create or replace function public.ensure_single_active_facial_profile()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if TG_OP = 'UPDATE' and NEW.active = true then
    update public.facial_profiles
       set active = false, status = 'inativo'
     where student_id = NEW.student_id and id <> NEW.id;
  end if;
  return NEW;
end;
$$;
