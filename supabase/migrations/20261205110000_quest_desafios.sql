-- Checkmat Quest, Fase 3: desafios Kids (tarefas de casa) aprovados pelo responsável com TOKEN.
-- Só ACRESCENTA tabelas, uma função e um tipo de aviso. Aplicar DEPOIS de 20261205100000_checkmat_quest_gas.sql (usa creditar_gas).
-- O TOKEN são os 4 últimos dígitos do telefone cadastrado do responsável: NADA é guardado nem gerado aqui; a conferência é no servidor.

CREATE TABLE IF NOT EXISTS public.quest_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  ativo boolean NOT NULL DEFAULT true,
  -- Dias de distribuição (0 = domingo ... 6 = sábado). Um desafio por dia programado: 2 dias = 2 desafios por semana.
  dias_semana smallint[] NOT NULL DEFAULT '{2,5}' CHECK (cardinality(dias_semana) <= 7 AND dias_semana <@ ARRAY[0,1,2,3,4,5,6]::smallint[]),
  gas_por_desafio integer NOT NULL DEFAULT 3 CHECK (gas_por_desafio BETWEEN 0 AND 100),
  max_tentativas integer NOT NULL DEFAULT 5 CHECK (max_tentativas BETWEEN 1 AND 20),
  bloqueio_minutos integer NOT NULL DEFAULT 15 CHECK (bloqueio_minutos BETWEEN 1 AND 1440),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.quest_config (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.quest_tarefas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL CHECK (char_length(titulo) BETWEEN 3 AND 80),
  orientacao text NOT NULL CHECK (char_length(orientacao) BETWEEN 3 AND 400),
  idade_min smallint NOT NULL DEFAULT 4 CHECK (idade_min BETWEEN 0 AND 30),
  idade_max smallint NOT NULL DEFAULT 15 CHECK (idade_max BETWEEN 0 AND 30),
  -- Vazio = usa o padrão da configuração.
  gas integer CHECK (gas IS NULL OR gas BETWEEN 0 AND 100),
  ativa boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (idade_min <= idade_max)
);

CREATE TABLE IF NOT EXISTS public.quest_desafios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  tarefa_id uuid NOT NULL REFERENCES public.quest_tarefas(id) ON DELETE RESTRICT,
  data date NOT NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'concluido', 'aprovado', 'expirado')),
  gas integer NOT NULL DEFAULT 0,
  concluido_em timestamptz,
  aprovado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Um desafio por criança por dia: gerar de novo (timer, tela aberta, chamada repetida) nunca duplica.
  UNIQUE (student_id, data)
);
CREATE INDEX IF NOT EXISTS quest_desafios_student_data_idx ON public.quest_desafios (student_id, data DESC);

-- Registro de cada tentativa de aprovação (acertos, erros e bloqueios): serve ao limite de tentativas e à consulta do Super Admin.
CREATE TABLE IF NOT EXISTS public.quest_aprovacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  desafio_id uuid NOT NULL REFERENCES public.quest_desafios(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  resultado text NOT NULL CHECK (resultado IN ('aprovado', 'token_errado', 'bloqueado', 'sem_telefone')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quest_aprovacoes_student_idx ON public.quest_aprovacoes (student_id, created_at DESC);

-- Aprovação ATÔMICA: só o primeiro chamador vence (status 'concluido' -> 'aprovado') e credita os GÁS na mesma transação.
-- Chamar de novo (clique duplo, repetição) devolve false e não credita nada.
CREATE OR REPLACE FUNCTION public.aprovar_desafio(_desafio uuid, _gas integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _aluno uuid;
  _dia date;
BEGIN
  UPDATE public.quest_desafios
     SET status = 'aprovado', aprovado_em = now(), gas = _gas
   WHERE id = _desafio AND status = 'concluido'
   RETURNING student_id, data INTO _aluno, _dia;
  IF _aluno IS NULL THEN
    RETURN false;
  END IF;
  IF _gas > 0 THEN
    PERFORM public.creditar_gas(_aluno, 'desafio', _gas, 'desafio:' || _desafio::text, 'Desafio aprovado', _desafio, NULL, _dia);
  END IF;
  RETURN true;
END $$;

-- Tarefas iniciais (o Super Admin edita, desativa e cadastra outras na tela do Quest).
INSERT INTO public.quest_tarefas (titulo, orientacao, idade_min, idade_max)
SELECT v.titulo, v.orientacao, v.idade_min, v.idade_max
FROM (VALUES
  ('Arrumar a cama', 'Ao acordar, estique o lençol e arrume o travesseiro. Cama arrumada, dia começa campeão!', 4, 15),
  ('Ler um livro', 'Escolha um livro e leia por 15 minutos, sem tela. Depois conte para alguém o que mais gostou.', 6, 15),
  ('Lavar a louça do lanche', 'Lave a louça do seu lanche com cuidado e deixe tudo no lugar. Peça ajuda para o que for pesado ou quebrável.', 10, 15),
  ('Arrumar o quarto de brinquedos', 'Separe o que está fora do lugar e deixe o quarto de brinquedos arrumado, como um tatame limpo.', 4, 12),
  ('Organizar os brinquedos', 'Guarde cada brinquedo no seu lugar, do menor ao maior. Vale até fazer uma fila de bonecos!', 4, 10),
  ('Guardar os próprios pertences', 'Guarde a mochila, os sapatos e o que é seu no lugar certo, sem precisar que alguém peça.', 4, 15),
  ('Preparar a mochila do treino', 'Separe o kimono, a faixa e a garrafinha de água e deixe a mochila pronta para o próximo treino.', 6, 15),
  ('Ajudar a pôr a mesa', 'Ajude a pôr a mesa para a refeição: pratos, talheres e copos no lugar.', 6, 15)
) AS v(titulo, orientacao, idade_min, idade_max)
WHERE NOT EXISTS (SELECT 1 FROM public.quest_tarefas);

-- Segurança: o navegador não escreve em desafios nem em aprovações (só o servidor). A administração gerencia tarefas e a configuração.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['quest_config', 'quest_tarefas', 'quest_desafios', 'quest_aprovacoes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['quest_config', 'quest_tarefas'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_admin" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "%s_admin" ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['quest_desafios', 'quest_aprovacoes'] LOOP
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_admin_le" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "%s_admin_le" ON public.%I FOR SELECT TO authenticated USING (public.is_admin())', t, t);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.aprovar_desafio(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aprovar_desafio(uuid, integer) TO service_role;

-- Aviso "A Progressive tem um novo desafio!" na fila de avisos (vai aos responsáveis, a criança não tem contato próprio).
ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_tipo_check;
ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_tipo_check CHECK (tipo IN (
  'lembrete_vespera', 'vencimento', 'atraso', 'aviso_professor_atraso', 'matricula_confirmada', 'cobranca_avulsa', 'graduacao', 'ausencia',
  'experimental_agendada', 'experimental_professor', 'experimental_lembrete', 'experimental_lembrete_professor', 'experimental_pos',
  'wellhub_professor', 'quest_desafio'
));
INSERT INTO public.whatsapp_templates (key, name, body) VALUES
  ('quest_desafio', 'Checkmat Quest: novo desafio',
   'A Progressive tem um novo desafio! {{aluno}} já pode ver no Checkmat Quest: {{tarefa}}. Quando cumprir, o responsável aprova com o TOKEN.')
ON CONFLICT (key) DO NOTHING;

NOTIFY pgrst, 'reload schema';
