-- Etapas 2 a 5: avisos novos, frequencia/geolocalizacao, produtos em massa, recados.
-- Uma migration so, para o Luis aplicar de uma vez (depois da 20261103120000_avisos_cobranca.sql).
-- Desenho: docs/superpowers/plans/2026-11-02-etapas-2-a-5.md

-- =====================================================================================
-- 1. Tipos de aviso novos na fila `notificacoes`
-- =====================================================================================
ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_tipo_check;
ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_tipo_check CHECK (tipo IN (
  'lembrete_vespera', 'vencimento', 'atraso', 'aviso_professor_atraso',
  'matricula_confirmada', 'cobranca_avulsa', 'graduacao', 'ausencia'
));

-- Modelos. DO NOTHING: nao sobrescreve texto que a administracao ja tenha editado.
INSERT INTO public.whatsapp_templates (key, name, body) VALUES
  ('matricula_confirmada', 'Matrícula confirmada',
   'Olá, {{nome}}! A matrícula de {{aluno}} na Progressive está confirmada e o pagamento foi recebido. Para entrar no portal, acesse {{portal}} com o e-mail cadastrado; no primeiro acesso a senha é o CPF (só números) e você escolhe uma nova. Para registrar o rosto (biometria), fale com a recepção no próximo treino. Bem-vindo(a)!'),
  ('cobranca_avulsa', 'Cobrança de produto',
   'Olá, {{nome}}. Foi gerada a cobrança "{{produto}}" para {{aluno}}, no valor de {{valor}}, com vencimento em {{data_vencimento}}. Pague pelo link: {{link_regularizacao}}'),
  ('graduacao', 'Graduação',
   'Parabéns, {{nome}}! {{aluno}} foi graduado(a): {{faixa}}. Continue firme no treino. Osu!'),
  ('ausencia', 'Ausência de mais de uma semana',
   'Olá, {{nome}}. Sentimos a falta de {{aluno}} nos treinos: já faz {{dias}} dias que não registramos presença. Está tudo bem? Esperamos você de volta no tatame!')
ON CONFLICT (key) DO NOTHING;

-- =====================================================================================
-- 2. Etapa 3: geolocalizacao, check-in por geo e regras de graduacao
-- =====================================================================================
ALTER TABLE public.academy_settings
  ADD COLUMN IF NOT EXISTS latitude NUMERIC(9, 6),
  ADD COLUMN IF NOT EXISTS longitude NUMERIC(9, 6),
  ADD COLUMN IF NOT EXISTS geo_radius_m INTEGER NOT NULL DEFAULT 150 CHECK (geo_radius_m BETWEEN 20 AND 2000);

-- Presenca registrada pelo celular do aluno (check-in por geolocalizacao).
ALTER TYPE public.attendance_source ADD VALUE IF NOT EXISTS 'geo';

-- Quantas aulas, a partir da ultima graduacao, para o aluno ficar pronto para a proxima faixa.
-- Os valores abaixo sao PLACEHOLDERS: a administracao ajusta na tela de regras de graduacao.
CREATE TABLE public.graduation_rules (
  belt public.belt_color PRIMARY KEY,
  aulas_para_proxima INTEGER NOT NULL DEFAULT 0 CHECK (aulas_para_proxima >= 0),
  meses_minimos INTEGER NOT NULL DEFAULT 0 CHECK (meses_minimos >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER graduation_rules_updated_at
  BEFORE UPDATE ON public.graduation_rules
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
GRANT SELECT, INSERT, UPDATE ON public.graduation_rules TO authenticated;
GRANT ALL ON public.graduation_rules TO service_role;
ALTER TABLE public.graduation_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "graduation_rules_read" ON public.graduation_rules FOR SELECT TO authenticated USING (true);
CREATE POLICY "graduation_rules_admin" ON public.graduation_rules FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

INSERT INTO public.graduation_rules (belt, aulas_para_proxima, meses_minimos) VALUES
  ('branca', 120, 12), ('cinza', 50, 6), ('amarela', 50, 6), ('laranja', 50, 6), ('verde', 50, 6),
  ('azul', 250, 18), ('roxa', 300, 18), ('marrom', 250, 12),
  ('preta', 0, 0), ('coral', 0, 0), ('vermelha', 0, 0)
ON CONFLICT (belt) DO NOTHING;

-- =====================================================================================
-- 3. Etapa 4: produtos e cobranca em massa
-- =====================================================================================
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
-- Somente a administracao enxerga produtos e precos (regra do projeto: professor nao ve dinheiro).
CREATE POLICY "products_admin" ON public.products FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

ALTER TABLE public.charges ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public.products(id) ON DELETE SET NULL;
-- Um produto so e cobrado uma vez de cada aluno (cobranca cancelada libera cobrar de novo). O codigo ja checa antes
-- ("ja cobrado"); o indice e a trava de verdade contra dois administradores cobrando ao mesmo tempo.
CREATE UNIQUE INDEX IF NOT EXISTS charges_product_student_unique_idx
  ON public.charges (product_id, student_id)
  WHERE product_id IS NOT NULL AND status <> 'cancelado';

-- =====================================================================================
-- 4. Etapa 5: recados temporarios em modal
-- =====================================================================================
CREATE TABLE public.recados (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo TEXT NOT NULL,
  mensagem TEXT NOT NULL,
  escopo TEXT NOT NULL CHECK (escopo IN ('todos', 'alunos')),
  inicio TIMESTAMPTZ NOT NULL DEFAULT now(),
  fim TIMESTAMPTZ NOT NULL,
  uma_vez BOOLEAN NOT NULL DEFAULT true,
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (fim > inicio)
);
CREATE TRIGGER recados_updated_at
  BEFORE UPDATE ON public.recados
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.recado_alunos (
  recado_id UUID NOT NULL REFERENCES public.recados(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  PRIMARY KEY (recado_id, student_id)
);

CREATE TABLE public.recado_leituras (
  recado_id UUID NOT NULL REFERENCES public.recados(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lida_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (recado_id, user_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.recados TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.recado_alunos TO authenticated;
-- Leituras sao gravadas so pelo servidor (service role); o usuario so consulta as proprias.
GRANT SELECT ON public.recado_leituras TO authenticated;
GRANT ALL ON public.recados, public.recado_alunos, public.recado_leituras TO service_role;
ALTER TABLE public.recados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recado_alunos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recado_leituras ENABLE ROW LEVEL SECURITY;

-- Quem gerencia recados e a administracao. Quem LE os recados que se aplicam a si faz isso por server function
-- (service role): a RLS nao expoe recados de outras pessoas a ninguem.
CREATE POLICY "recados_admin" ON public.recados FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "recado_alunos_admin" ON public.recado_alunos FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "recado_leituras_own_select" ON public.recado_leituras FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());
