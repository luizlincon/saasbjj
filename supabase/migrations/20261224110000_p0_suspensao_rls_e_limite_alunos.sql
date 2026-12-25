-- P0 (revisão 2026-12-24): suspensão vale no BANCO, não só no servidor; limite de alunos com trava.
--
-- 1. academia_pode_escrever() existia mas não era usada em nenhuma policy: academia suspensa/cancelada/trial
--    vencido escrevia direto pelo navegador (PostgREST com o próprio JWT). Agora toda tabela de dados com
--    academia_id ganha policies RESTRICTIVE só de escrita (INSERT/UPDATE/DELETE). Leitura continua.
--    Exceção: profiles (o próprio usuário precisa concluir a troca de senha e editar o próprio perfil mesmo
--    com a academia suspensa; a policy permissiva já limita ao próprio id).
-- 2. Funções SECURITY DEFINER executáveis por authenticated que escrevem (set_user_role, marcar_aviso_lido)
--    passam a exigir academia que pode escrever (dono do SaaS isento).
-- 3. Limite de alunos: trigger com advisory lock por academia conta ocupantes na transição que passa a ocupar
--    vaga (students entrando em ativo/inadimplente/suspenso, ou enrollment pendente de aluno inativo).
--    Ocupante = status ativo/inadimplente/suspenso OU inativo com matrícula pendente (mesma definição do
--    código em saas-assinatura.server.ts). Quem já ocupa não é barrado em update comum; academia já acima do
--    limite não perde aluno, só não ganha novo ocupante. Trial sem plano: 50. Ativa sem assinatura: sem limite
--    (cortesia academia nº 1, igual ao código). Assinatura com plano inexistente: falha fechado.
-- Idempotente: pode rodar mais de uma vez.

CREATE OR REPLACE FUNCTION public.academia_pode_escrever_id(_ac UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT a.status IN ('ativa','inadimplente')
        OR (a.status = 'trial' AND (a.trial_ate IS NULL OR a.trial_ate > now()))
    FROM public.academias a WHERE a.id = _ac
  ), false)
$$;
REVOKE ALL ON FUNCTION public.academia_pode_escrever_id(UUID) FROM PUBLIC;
-- anon precisa executar para a policy restritiva dele avaliar (a função só devolve um booleano de status).
GRANT EXECUTE ON FUNCTION public.academia_pode_escrever_id(UUID) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.exigir_academia_pode_escrever()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- service_role (auth.uid() nulo) é o servidor: a trava dele é o cliente escopado. Dono do SaaS isento.
  IF auth.uid() IS NOT NULL AND NOT public.eh_dono_saas() AND NOT public.academia_pode_escrever() THEN
    RAISE EXCEPTION 'academia_somente_leitura' USING ERRCODE = '42501',
      HINT = 'A conta da academia está em modo somente leitura (assinatura pendente).';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.exigir_academia_pode_escrever() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exigir_academia_pode_escrever() TO authenticated, service_role;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'academia_id' AND NOT a.attisdropped
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
      AND c.relname NOT IN ('profiles')
    ORDER BY c.relname
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS saas_somente_leitura_insert ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY saas_somente_leitura_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated '
      || 'WITH CHECK ((select public.academia_pode_escrever()) OR (select public.eh_dono_saas()))', t);
    EXECUTE format('DROP POLICY IF EXISTS saas_somente_leitura_update ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY saas_somente_leitura_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated '
      || 'USING ((select public.academia_pode_escrever()) OR (select public.eh_dono_saas())) '
      || 'WITH CHECK ((select public.academia_pode_escrever()) OR (select public.eh_dono_saas()))', t);
    EXECUTE format('DROP POLICY IF EXISTS saas_somente_leitura_delete ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY saas_somente_leitura_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated '
      || 'USING ((select public.academia_pode_escrever()) OR (select public.eh_dono_saas()))', t);
    -- Visitante sem login (academia única): escrita só se ela pode escrever.
    EXECUTE format('DROP POLICY IF EXISTS saas_somente_leitura_anon_insert ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY saas_somente_leitura_anon_insert ON public.%I AS RESTRICTIVE FOR INSERT TO anon '
      || 'WITH CHECK (public.academia_pode_escrever_id(public.academia_unica()))', t);
    EXECUTE format('DROP POLICY IF EXISTS saas_somente_leitura_anon_update ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY saas_somente_leitura_anon_update ON public.%I AS RESTRICTIVE FOR UPDATE TO anon '
      || 'USING (public.academia_pode_escrever_id(public.academia_unica())) '
      || 'WITH CHECK (public.academia_pode_escrever_id(public.academia_unica()))', t);
    EXECUTE format('DROP POLICY IF EXISTS saas_somente_leitura_anon_delete ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY saas_somente_leitura_anon_delete ON public.%I AS RESTRICTIVE FOR DELETE TO anon '
      || 'USING (public.academia_pode_escrever_id(public.academia_unica()))', t);
  END LOOP;
END $$;

-- set_user_role e marcar_aviso_lido: mesma definição de 20261219120000 + trava de somente leitura.
CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role app_role, _enable boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _ac UUID := public.academia_atual();
BEGIN
  PERFORM public.exigir_academia_pode_escrever();
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Apenas administradores podem alterar papeis'; END IF;
  IF _user_id = auth.uid() THEN RAISE EXCEPTION 'Nao e permitido alterar o proprio papel'; END IF;
  IF _ac IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.academia_membros m WHERE m.user_id = _user_id AND m.academia_id = _ac
  ) THEN
    RAISE EXCEPTION 'Usuario nao pertence a esta academia';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'admin_master') AND NOT public.is_admin_master() THEN
    RAISE EXCEPTION 'Apenas o Admin Master pode gerenciar outro Admin Master';
  END IF;
  IF _role IN ('admin', 'admin_master') AND NOT public.is_admin_master() THEN
    RAISE EXCEPTION 'Apenas o Admin Master pode dar ou tirar o acesso de administracao';
  END IF;
  IF _enable THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role) ON CONFLICT DO NOTHING;
    IF _role = 'teacher' THEN
      INSERT INTO public.colaborador_permissoes (user_id, permissao)
      SELECT _user_id, p FROM unnest(ARRAY['alunos_ver', 'chamada', 'terminal', 'graduar']) AS p
      ON CONFLICT DO NOTHING;
    END IF;
  ELSE
    IF _role IN ('admin', 'admin_master') AND
       (SELECT count(DISTINCT ur.user_id) FROM public.user_roles ur
          JOIN public.academia_membros m ON m.user_id = ur.user_id AND m.academia_id = _ac
         WHERE ur.role IN ('admin', 'admin_master') AND ur.user_id <> _user_id) = 0 THEN
      RAISE EXCEPTION 'E necessario manter ao menos um administrador ativo nesta academia';
    END IF;
    DELETE FROM public.user_roles WHERE user_id = _user_id AND role = _role;
    IF _role = 'teacher' THEN
      DELETE FROM public.colaborador_permissoes WHERE user_id = _user_id;
    END IF;
  END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.marcar_aviso_lido(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.exigir_academia_pode_escrever();
  UPDATE public.notificacoes
  SET status = 'lida', lida_em = now()
  WHERE id = _id
    AND canal = 'painel'
    AND academia_id = public.academia_atual()
    AND (teacher_id = public.current_teacher_id() OR public.is_admin());
END $$;

-- ===== Limite de alunos com trava transacional =====
CREATE OR REPLACE FUNCTION public.saas_limite_alunos(_ac UUID)
RETURNS INTEGER LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _status TEXT;
  _plano TEXT;
  _limite INTEGER;
BEGIN
  SELECT status INTO _status FROM public.academias WHERE id = _ac;
  IF _status IS NULL THEN RAISE EXCEPTION 'academia_inexistente' USING ERRCODE = '23503'; END IF;
  SELECT plano_codigo INTO _plano FROM public.academia_assinaturas WHERE academia_id = _ac;
  IF _plano IS NOT NULL THEN
    SELECT limite_alunos INTO _limite FROM public.saas_planos WHERE codigo = _plano;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'plano_inexistente' USING ERRCODE = '23503', HINT = 'Assinatura aponta para plano que não existe: falhar fechado.';
    END IF;
    RETURN _limite; -- NULL = ilimitado
  END IF;
  RETURN CASE WHEN _status = 'trial' THEN 50 ELSE NULL END;
END $$;
REVOKE ALL ON FUNCTION public.saas_limite_alunos(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saas_limite_alunos(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.saas_contar_ocupantes(_ac UUID, _exceto UUID DEFAULT NULL)
RETURNS BIGINT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*) FROM public.students s
  WHERE s.academia_id = _ac
    AND (_exceto IS NULL OR s.id <> _exceto)
    AND (s.status IN ('ativo','inadimplente','suspenso')
         OR (s.status = 'inativo' AND EXISTS (
               SELECT 1 FROM public.enrollments e
               WHERE e.student_id = s.id AND e.academia_id = _ac AND e.status = 'pendente')))
$$;
REVOKE ALL ON FUNCTION public.saas_contar_ocupantes(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saas_contar_ocupantes(UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.saas_exigir_vaga(_ac UUID, _aluno UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _limite INTEGER;
BEGIN
  IF _ac IS NULL THEN RAISE EXCEPTION 'academia_obrigatoria' USING ERRCODE = '23502'; END IF;
  -- Serializa quem ocupa vaga na mesma academia até o fim da transação (check-then-insert sem corrida).
  PERFORM pg_advisory_xact_lock(hashtextextended('saas-vaga:' || _ac::text, 0));
  _limite := public.saas_limite_alunos(_ac);
  IF _limite IS NOT NULL AND public.saas_contar_ocupantes(_ac, _aluno) >= _limite THEN
    RAISE EXCEPTION 'limite_alunos_plano' USING ERRCODE = 'P0001',
      HINT = 'O limite de alunos do plano foi atingido. Faça upgrade para cadastrar mais.';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.saas_exigir_vaga(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saas_exigir_vaga(UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.saas_vaga_ao_mudar_aluno()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _ocupava BOOLEAN := false;
  _ocupa BOOLEAN;
BEGIN
  _ocupa := NEW.status IN ('ativo','inadimplente','suspenso');
  IF TG_OP = 'UPDATE' THEN
    _ocupava := OLD.status IN ('ativo','inadimplente','suspenso')
      OR (OLD.status = 'inativo' AND EXISTS (
            SELECT 1 FROM public.enrollments e
            WHERE e.student_id = OLD.id AND e.academia_id = OLD.academia_id AND e.status = 'pendente'));
    -- Mudar de academia ocupando vaga também consome vaga na academia nova.
    IF OLD.academia_id = NEW.academia_id AND (_ocupava OR NOT _ocupa) THEN RETURN NEW; END IF;
  ELSIF NOT _ocupa THEN
    RETURN NEW;
  END IF;
  PERFORM public.saas_exigir_vaga(NEW.academia_id, NEW.id);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS saas_vaga_aluno ON public.students;
CREATE TRIGGER saas_vaga_aluno
  BEFORE INSERT OR UPDATE OF status, academia_id ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.saas_vaga_ao_mudar_aluno();

CREATE OR REPLACE FUNCTION public.saas_vaga_ao_mudar_matricula()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _status TEXT;
  _ja_contava BOOLEAN := false;
BEGIN
  IF NEW.status <> 'pendente' THEN RETURN NEW; END IF;
  SELECT status INTO _status FROM public.students WHERE id = NEW.student_id AND academia_id = NEW.academia_id;
  -- Aluno ativo/inadimplente/suspenso já ocupa; aluno de outra academia é problema de FK/tenant, não de vaga.
  IF _status IS NULL OR _status <> 'inativo' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'pendente' AND OLD.student_id = NEW.student_id AND OLD.academia_id = NEW.academia_id THEN
    RETURN NEW;
  END IF;
  -- Outra matrícula pendente do mesmo aluno já o fazia contar.
  SELECT EXISTS (
    SELECT 1 FROM public.enrollments e
    WHERE e.student_id = NEW.student_id AND e.academia_id = NEW.academia_id
      AND e.status = 'pendente' AND e.id <> NEW.id
  ) INTO _ja_contava;
  IF _ja_contava THEN RETURN NEW; END IF;
  PERFORM public.saas_exigir_vaga(NEW.academia_id, NEW.student_id);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS saas_vaga_matricula ON public.enrollments;
CREATE TRIGGER saas_vaga_matricula
  BEFORE INSERT OR UPDATE OF status, student_id, academia_id ON public.enrollments
  FOR EACH ROW EXECUTE FUNCTION public.saas_vaga_ao_mudar_matricula();
