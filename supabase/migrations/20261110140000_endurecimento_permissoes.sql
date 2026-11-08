-- Endurecimento de permissões (auditoria de 08/11/2026).
--
-- 1) student_facial_status era uma visão que rodava como dono do banco: qualquer pessoa, até sem login, lia o
--    cadastro facial de todos os alunos (foto, vetores do rosto) e ainda podia alterar/apagar por ela.
-- 2) O aluno (e responsável, professor, pessoa) podia editar no PRÓPRIO cadastro campos que são da administração:
--    situação, faixa, observações, código de cliente do Asaas, CPF... Agora esses campos só a administração muda.
-- 3) Modelos de mensagem de WhatsApp eram legíveis por qualquer usuário logado: só administração e professor.
-- 4) Funções administrativas e de gatilho ficavam executáveis por visitantes: fechadas.
-- 5) Privilégios de TRUNCATE/REFERENCES/TRIGGER removidos de visitante e usuário logado (RLS não cobre TRUNCATE).

-- 1) visão com as regras de acesso de quem consulta; só leitura -------------------------------------------------
alter view public.student_facial_status set (security_invoker = true);
revoke all on public.student_facial_status from anon, authenticated;
grant select on public.student_facial_status to authenticated;

-- 2) campos protegidos no próprio cadastro ---------------------------------------------------------------------
-- Argumentos: nomes das colunas. Prefixo "?" = pode ser PREENCHIDA se estiver vazia (nunca trocada).
-- Passa direto: servidor (sem usuário: service_role), administração e gatilhos internos (pg_trigger_depth() > 1,
-- como o que sincroniza a situação do aluno com cobranças vencidas).
create or replace function public.proteger_colunas_do_proprio_cadastro()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  arg text;
  col text;
  velho jsonb := case when TG_OP = 'UPDATE' then to_jsonb(OLD) else '{}'::jsonb end;
  novo  jsonb := to_jsonb(NEW);
begin
  if auth.uid() is null then return NEW; end if;
  if pg_trigger_depth() > 1 then return NEW; end if;
  if public.is_admin() or public.is_admin_master() then return NEW; end if;

  foreach arg in array TG_ARGV loop
    col := ltrim(arg, '?');
    if TG_OP = 'INSERT' then
      -- cadastro novo por conta própria: só pode nascer com os valores padrão nos campos protegidos
      if novo -> col is not null and novo -> col <> 'null'::jsonb
         and col not in ('id', 'user_id', 'created_at', 'updated_at', 'cpf', 'birth_date', 'is_minor')
         and not (col = 'status' and novo ->> col = 'ativo')
         and not (col = 'belt' and novo ->> col = 'branca')
         and not (col = 'degree' and novo ->> col = '0') then
        raise exception 'O campo % só pode ser definido pela administração', col using errcode = '42501';
      end if;
    elsif velho -> col is distinct from novo -> col then
      if left(arg, 1) = '?' and (velho -> col is null or velho -> col = 'null'::jsonb) then
        continue;
      end if;
      raise exception 'O campo % só pode ser alterado pela administração', col using errcode = '42501';
    end if;
  end loop;
  return NEW;
end;
$$;

drop trigger if exists t_proteger_students_upd on public.students;
create trigger t_proteger_students_upd before update on public.students
  for each row execute function public.proteger_colunas_do_proprio_cadastro(
    'id', 'user_id', 'status', 'belt', 'degree', 'notes', 'asaas_customer_id', 'people_id', 'is_minor', 'created_at',
    '?cpf', '?birth_date');
drop trigger if exists t_proteger_students_ins on public.students;
create trigger t_proteger_students_ins before insert on public.students
  for each row execute function public.proteger_colunas_do_proprio_cadastro(
    'status', 'belt', 'degree', 'notes', 'asaas_customer_id');

drop trigger if exists t_proteger_guardians_upd on public.guardians;
create trigger t_proteger_guardians_upd before update on public.guardians
  for each row execute function public.proteger_colunas_do_proprio_cadastro(
    'id', 'user_id', 'asaas_customer_id', 'people_id', 'created_at', '?cpf');

drop trigger if exists t_proteger_teachers_upd on public.teachers;
create trigger t_proteger_teachers_upd before update on public.teachers
  for each row execute function public.proteger_colunas_do_proprio_cadastro(
    'id', 'user_id', 'active', 'belt', 'created_at');

drop trigger if exists t_proteger_people_upd on public.people;
create trigger t_proteger_people_upd before update on public.people
  for each row execute function public.proteger_colunas_do_proprio_cadastro(
    'id', 'user_id', 'metadata', 'created_at', '?cpf');

-- 3) modelos de WhatsApp: só administração e professor leem (wa_templates_staff_read) -----------------------------
drop policy if exists "Teachers and students can read active templates" on public.whatsapp_templates;

-- 4) funções ----------------------------------------------------------------------------------------------------
-- Administrativas: só usuário logado (a própria função ainda confere o papel).
revoke execute on function public.admin_list_users() from public, anon;
revoke execute on function public.claim_initial_admin(text) from public, anon;
revoke execute on function public.set_user_role(uuid, public.app_role, boolean) from public, anon;
revoke execute on function public.marcar_aviso_lido(uuid) from public, anon;
grant execute on function public.admin_list_users() to authenticated, service_role;
grant execute on function public.claim_initial_admin(text) to authenticated, service_role;
grant execute on function public.set_user_role(uuid, public.app_role, boolean) to authenticated, service_role;
grant execute on function public.marcar_aviso_lido(uuid) to authenticated, service_role;

-- Funções de gatilho: ninguém as chama direto.
revoke execute on function public.consortium_aplicar_contemplacao() from public, anon, authenticated;
revoke execute on function public.consortium_auditar() from public, anon, authenticated;
revoke execute on function public.consortium_criar_entrega() from public, anon, authenticated;
revoke execute on function public.enforce_enrollment_pricing() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.sync_student_status() from public, anon, authenticated;
revoke execute on function public.proteger_colunas_do_proprio_cadastro() from public, anon, authenticated;

-- 5) privilégios que a RLS não cobre ---------------------------------------------------------------------------
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate, references, trigger on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;

notify pgrst, 'reload schema';
