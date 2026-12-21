-- Achado na varredura com 100 academias: afiliado_cliques_resumo(_afiliado, _academia) e SECURITY
-- DEFINER, esta liberada para `authenticated` e usava o `_academia` informado por quem chama.
-- Qualquer usuario logado (ate um aluno) podia pedir os cliques de afiliados de OUTRA academia.
-- Agora so o servidor (service_role) e o dono do SaaS escolhem a academia; os demais so veem a propria.
create or replace function public.afiliado_cliques_resumo(_afiliado uuid default null, _academia uuid default null)
returns table(out_afiliado_id uuid, out_pessoas bigint, out_visitas bigint)
language sql stable security definer set search_path to 'public' as $$
  select c.afiliado_id, count(distinct c.visitante), count(*)
    from public.afiliado_cliques c
   where c.academia_id = case
           when auth.role() = 'service_role' or public.eh_dono_saas() then coalesce(_academia, public.academia_atual())
           else public.academia_atual()
         end
     and (_afiliado is null or c.afiliado_id = _afiliado)
   group by c.afiliado_id;
$$;
