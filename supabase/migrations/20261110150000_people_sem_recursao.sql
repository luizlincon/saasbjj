-- As regras de acesso de `people` e `family_relationships` se consultavam em círculo ("infinite recursion detected in
-- policy for relation people"): qualquer leitura de `people` por usuário logado falhava. Uma função que ignora a RLS
-- (só devolve os ids de pessoa do PRÓPRIO usuário) quebra o círculo sem abrir nada além do que as regras já diziam.

create or replace function public.minhas_pessoas()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.people where user_id = auth.uid()
$$;

revoke execute on function public.minhas_pessoas() from public, anon;
grant execute on function public.minhas_pessoas() to authenticated, service_role;

drop policy if exists people_select_self_or_family_or_admin on public.people;
create policy people_select_self_or_family_or_admin on public.people
  for select to authenticated
  using (
    public.is_admin()
    or user_id = auth.uid()
    or exists (select 1 from public.family_relationships fr
               where fr.child_person_id = people.id and fr.parent_person_id in (select public.minhas_pessoas()))
    or exists (select 1 from public.family_relationships fr
               where fr.parent_person_id = people.id and fr.child_person_id in (select public.minhas_pessoas()))
  );

drop policy if exists family_select_member_or_admin on public.family_relationships;
create policy family_select_member_or_admin on public.family_relationships
  for select to authenticated
  using (
    public.is_admin()
    or parent_person_id in (select public.minhas_pessoas())
    or child_person_id in (select public.minhas_pessoas())
  );

notify pgrst, 'reload schema';
