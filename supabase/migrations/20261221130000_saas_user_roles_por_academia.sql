-- Achado na revisao: `user_roles_select` deixava QUALQUER admin ler os papeis de TODAS as academias
-- (is_admin() e global e a tabela nao tem academia_id). Agora o admin so enxerga papeis de usuarios da propria
-- academia; cada um continua vendo os seus. O dono do SaaS ve tudo.
drop policy if exists "user_roles_select" on public.user_roles;
create policy "user_roles_select" on public.user_roles for select to authenticated
using (
  user_id = auth.uid()
  or (select public.eh_dono_saas())
  or (
    (select public.is_admin())
    and exists (
      select 1 from public.academia_membros m
      where m.user_id = user_roles.user_id and m.academia_id = (select public.academia_atual())
    )
  )
);
