-- Professor só enxerga e gradua os alunos DAS TURMAS DELE.
-- 1) `wa_logs_staff_read` liberava ao professor TODOS os registros de cobrança por WhatsApp (telefone e texto com atraso de qualquer
--    aluno), por cima da regra correta "professor vê os logs dos alunos da turma". As regras se somam, então a ampla vencia.
-- 2) `graduations_staff_insert` deixava qualquer professor gravar graduação de qualquer aluno, mesmo sem poder vê-lo.
drop policy if exists wa_logs_staff_read on public.whatsapp_logs;

drop policy if exists graduations_staff_insert on public.graduations;
create policy graduations_staff_insert on public.graduations
  for insert to authenticated
  with check (
    public.is_admin()
    or (public.has_role(auth.uid(), 'teacher'::public.app_role) and public.can_view_student(student_id))
  );

notify pgrst, 'reload schema';
