-- SaaS multi-academia, FASE 3 (banco): herança da academia.
-- Gatilhos e funções SQL (ex.: crédito de GÁS, equipar item, auditoria) inserem linhas sem passar pelo código do
-- servidor e sem usuário logado, então `academia_para_insercao()` pode vir NULL quando há 2+ academias. Em vez de
-- falhar, a linha herda a academia da linha "pai" (aluno, matrícula, cobrança, turma, afiliado, cota, grupo ou
-- usuário). A coluna é NOT NULL: se nenhum pai for encontrado, o insert falha (nunca grava na academia errada).
-- Depende de 20261218110000_saas_isolamento.sql. Idempotente.

CREATE OR REPLACE FUNCTION public.academia_herdada(j JSONB)
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- (coluna do registro novo, tabela pai, coluna do id na tabela pai)
  pares TEXT[][] := ARRAY[
    ['student_id','students','id'],
    ['enrollment_id','enrollments','id'],
    ['charge_id','charges','id'],
    ['class_id','classes','id'],
    ['afiliado_id','afiliados','id'],
    ['member_id','consortium_members','id'],
    ['group_id','consortium_groups','id'],
    ['user_id','academia_membros','user_id'],
    ['ator','academia_membros','user_id']
  ];
  i INT;
  valor TEXT;
  achada UUID;
BEGIN
  FOR i IN 1 .. array_length(pares, 1) LOOP
    valor := j ->> pares[i][1];
    IF valor IS NULL THEN CONTINUE; END IF;
    EXECUTE format('SELECT academia_id FROM public.%I WHERE %I = $1::uuid LIMIT 1', pares[i][2], pares[i][3])
      INTO achada USING valor;
    IF achada IS NOT NULL THEN RETURN achada; END IF;
  END LOOP;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.herdar_academia()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.academia_id IS NULL THEN
    NEW.academia_id := public.academia_herdada(to_jsonb(NEW));
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.academia_herdada(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.academia_herdada(JSONB) TO service_role;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'academia_id' AND NOT a.attisdropped
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
      AND c.relname NOT IN ('academias','academia_membros','saas_donos','user_roles','admin_bootstrap')
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS aa_herdar_academia ON public.%I', t);
    EXECUTE format('CREATE TRIGGER aa_herdar_academia BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.herdar_academia()', t);
  END LOOP;
END $$;
