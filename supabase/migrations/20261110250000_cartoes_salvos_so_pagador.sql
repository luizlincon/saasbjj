-- O cartão salvo (bandeira, 4 últimos dígitos, motivo da recusa) é do PAGADOR: o responsável financeiro da matrícula, ou o próprio
-- aluno adulto que paga por si, ou a administração. Um cônjuge/dependente que enxerga a matrícula NÃO vê o cartão do titular.

drop policy if exists cartoes_salvos_ver on public.cartoes_salvos;
create policy cartoes_salvos_ver on public.cartoes_salvos
  for select to authenticated using (
    public.is_admin()
    or exists (
      select 1
      from public.enrollments e
      left join public.guardians g on g.id = e.payer_guardian_id
      left join public.students s on s.id = e.student_id
      where e.cartao_id = cartoes_salvos.id
        and (
          (e.payer_guardian_id is not null and g.user_id = auth.uid())
          or (e.payer_guardian_id is null and s.user_id = auth.uid())
        )
    )
  );

notify pgrst, 'reload schema';
