-- Colaboradores: permissões por pessoa e correções da auditoria de acessos de 2026-11-25.
--
-- Permissões que a administração liga/desliga por colaborador (professor). Administração tem todas.
--   alunos_ver       ver alunos (lista e ficha), de toda a academia
--   chamada          lançar presença / chamada manual
--   terminal         operar o terminal facial e ver os não identificados
--   cadastro_facial  cadastrar e desativar o rosto do aluno
--   graduar          graduar aluno (faixa e grau)
-- Professores que já existem ficam com alunos_ver, chamada, terminal e graduar (o que já faziam). cadastro_facial
-- continua só para quem a administração liberar.
--
-- Correções: admin_master enxerga tudo que o admin enxerga (can_view_student); Configurações da academia só o master
-- altera; só o master dá ou tira o papel de administrador; ninguém cria perfil facial fora do fluxo do servidor.

-- ============================================================ catálogo e vínculo
CREATE TABLE IF NOT EXISTS public.colaborador_permissoes (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permissao text NOT NULL CHECK (permissao IN ('alunos_ver', 'chamada', 'terminal', 'cadastro_facial', 'graduar')),
  concedida_por uuid,
  concedida_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, permissao)
);
ALTER TABLE public.colaborador_permissoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY colaborador_permissoes_admin ON public.colaborador_permissoes FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY colaborador_permissoes_propria ON public.colaborador_permissoes FOR SELECT TO authenticated
  USING (user_id = auth.uid());
GRANT SELECT, INSERT, DELETE ON public.colaborador_permissoes TO authenticated;
GRANT ALL ON public.colaborador_permissoes TO service_role;

-- Quem concedeu é sempre quem está logado (não vem do navegador).
CREATE OR REPLACE FUNCTION public.colaborador_permissoes_autor()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.concedida_por := COALESCE(auth.uid(), NEW.concedida_por);
  NEW.concedida_em := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_colaborador_permissoes_autor ON public.colaborador_permissoes;
CREATE TRIGGER t_colaborador_permissoes_autor BEFORE INSERT ON public.colaborador_permissoes
  FOR EACH ROW EXECUTE FUNCTION public.colaborador_permissoes_autor();

-- Histórico de quem deu e tirou cada permissão (só cresce).
CREATE TABLE IF NOT EXISTS public.colaborador_permissoes_log (
  id bigserial PRIMARY KEY,
  em timestamptz NOT NULL DEFAULT now(),
  por uuid,
  user_id uuid NOT NULL,
  permissao text NOT NULL,
  acao text NOT NULL CHECK (acao IN ('concedeu', 'retirou'))
);
ALTER TABLE public.colaborador_permissoes_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY colaborador_permissoes_log_admin ON public.colaborador_permissoes_log FOR SELECT TO authenticated USING (public.is_admin());
GRANT SELECT ON public.colaborador_permissoes_log TO authenticated;
GRANT ALL ON public.colaborador_permissoes_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.colaborador_permissoes_log_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.colaborador_permissoes_registrar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.colaborador_permissoes_log (por, user_id, permissao, acao)
  VALUES (auth.uid(), CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END,
          CASE WHEN TG_OP = 'DELETE' THEN OLD.permissao ELSE NEW.permissao END,
          CASE WHEN TG_OP = 'DELETE' THEN 'retirou' ELSE 'concedeu' END);
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.colaborador_permissoes_registrar() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_colaborador_permissoes ON public.colaborador_permissoes;
CREATE TRIGGER a_colaborador_permissoes AFTER INSERT OR DELETE ON public.colaborador_permissoes
  FOR EACH ROW EXECUTE FUNCTION public.colaborador_permissoes_registrar();

-- Professores atuais mantêm o que já faziam.
INSERT INTO public.colaborador_permissoes (user_id, permissao)
SELECT ur.user_id, p.permissao
  FROM public.user_roles ur
 CROSS JOIN (VALUES ('alunos_ver'), ('chamada'), ('terminal'), ('graduar')) AS p(permissao)
 WHERE ur.role = 'teacher'
ON CONFLICT DO NOTHING;

-- ============================================================ funções de checagem
/** Usuário (por id) tem a permissão? Administração tem todas; colaborador precisa do papel teacher E da permissão. */
CREATE OR REPLACE FUNCTION public.usuario_tem_permissao(_user_id uuid, _permissao text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('admin', 'admin_master'))
      OR (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'teacher')
          AND EXISTS (SELECT 1 FROM public.colaborador_permissoes WHERE user_id = _user_id AND permissao = _permissao));
$$;
REVOKE EXECUTE ON FUNCTION public.usuario_tem_permissao(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.usuario_tem_permissao(uuid, text) TO service_role;

/** O usuário logado tem a permissão? (usada nas regras do banco e pelo navegador) */
CREATE OR REPLACE FUNCTION public.tem_permissao(_permissao text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_tem_permissao(auth.uid(), _permissao);
$$;
REVOKE EXECUTE ON FUNCTION public.tem_permissao(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tem_permissao(text) TO authenticated, service_role;

-- ============================================================ quem vê o aluno
-- Administração (admin OU master), quem tem "ver alunos", o próprio aluno e o responsável.
CREATE OR REPLACE FUNCTION public.can_view_student(_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin()
    OR public.tem_permissao('alunos_ver')
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = _student_id AND s.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.guardian_students gs
               JOIN public.guardians g ON g.id = gs.guardian_id
               WHERE gs.student_id = _student_id AND g.user_id = auth.uid());
$$;

-- ============================================================ chamada, terminal, graduação, rosto
DROP POLICY IF EXISTS "attendance_staff_write" ON public.attendance;
CREATE POLICY "attendance_staff_write" ON public.attendance FOR INSERT TO authenticated
  WITH CHECK (public.tem_permissao('chamada'));

DROP POLICY IF EXISTS "facial_events_staff" ON public.facial_events;
CREATE POLICY "facial_events_staff" ON public.facial_events FOR SELECT TO authenticated
  USING (public.tem_permissao('terminal'));
DROP POLICY IF EXISTS "facial_events_insert" ON public.facial_events;
CREATE POLICY "facial_events_insert" ON public.facial_events FOR INSERT TO authenticated
  WITH CHECK (public.tem_permissao('terminal'));

-- `graduation_history` é uma tabela antiga: em bancos novos (como a VPS) ela não existe, e aí não há o que proteger.
DO $$
BEGIN
  IF to_regclass('public.graduation_history') IS NOT NULL THEN
    DROP POLICY IF EXISTS "graduation_staff_insert" ON public.graduation_history;
    CREATE POLICY "graduation_staff_insert" ON public.graduation_history FOR INSERT TO authenticated
      WITH CHECK (public.tem_permissao('graduar'));
  END IF;
END
$$;
DROP POLICY IF EXISTS graduations_staff_insert ON public.graduations;
CREATE POLICY graduations_staff_insert ON public.graduations FOR INSERT TO authenticated
  WITH CHECK (public.tem_permissao('graduar'));

-- Perfil facial só nasce pelo servidor (consentimento + serviço de reconhecimento); ninguém insere direto.
DROP POLICY IF EXISTS "facial_profiles_self_insert" ON public.facial_profiles;

-- ============================================================ configurações: só o master
DROP POLICY IF EXISTS "academy_settings_admin" ON public.academy_settings;
CREATE POLICY "academy_settings_admin" ON public.academy_settings FOR ALL TO authenticated
  USING (public.is_admin_master()) WITH CHECK (public.is_admin_master());

-- ============================================================ papéis: só o master mexe em administrador
CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role app_role, _enable boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Apenas administradores podem alterar papeis'; END IF;
  IF _user_id = auth.uid() THEN RAISE EXCEPTION 'Nao e permitido alterar o proprio papel'; END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'admin_master') AND NOT public.is_admin_master() THEN
    RAISE EXCEPTION 'Apenas o Admin Master pode gerenciar outro Admin Master';
  END IF;
  IF _role IN ('admin', 'admin_master') AND NOT public.is_admin_master() THEN
    RAISE EXCEPTION 'Apenas o Admin Master pode dar ou tirar o acesso de administracao';
  END IF;

  IF _enable THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role) ON CONFLICT DO NOTHING;
    -- Professor novo começa com as permissões de professor (cadastro facial fica a critério da administração).
    IF _role = 'teacher' THEN
      INSERT INTO public.colaborador_permissoes (user_id, permissao)
      SELECT _user_id, p FROM unnest(ARRAY['alunos_ver', 'chamada', 'terminal', 'graduar']) AS p
      ON CONFLICT DO NOTHING;
    END IF;
  ELSE
    IF _role IN ('admin', 'admin_master') AND
       (SELECT count(DISTINCT user_id) FROM public.user_roles WHERE role IN ('admin', 'admin_master') AND user_id <> _user_id) = 0 THEN
      RAISE EXCEPTION 'E necessario manter ao menos um administrador ativo no sistema';
    END IF;
    DELETE FROM public.user_roles WHERE user_id = _user_id AND role = _role;
    IF _role = 'teacher' THEN
      DELETE FROM public.colaborador_permissoes WHERE user_id = _user_id;
    END IF;
  END IF;
  RETURN true;
END $$;
