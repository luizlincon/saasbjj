-- Checkmat Quest, Fase 2: extrato de GÁS. Cada presença registrada (facial, geolocalização ou manual) credita 10 GÁS UMA vez.
-- Só ACRESCENTA (tabela, funções e gatilhos novos); não altera attendance, cobranças nem matrículas.
-- Aplicar ANTES do deploy desta versão. Sem esta migration a tela do Quest continua funcionando, calculando o saldo pelas presenças.
--
-- Idempotência: `chave` é única ('presenca:<id da presença>'), então repetir a chamada nunca credita duas vezes.
-- O gatilho nunca derruba a presença: se algo falhar no crédito, a presença é gravada do mesmo jeito (aviso no log do Postgres).
-- Observação de regra: attendance já tem UNIQUE (student_id, attended_on), então hoje é UMA presença (e 10 GÁS) por aluno por dia.

CREATE TABLE IF NOT EXISTS public.gas_extrato (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  origem text NOT NULL CHECK (origem IN ('presenca', 'estorno', 'desafio', 'medalha', 'bau', 'ajuste')),
  descricao text NOT NULL,
  quantidade integer NOT NULL CHECK (quantidade <> 0),
  saldo_apos integer NOT NULL,
  chave text NOT NULL UNIQUE,
  referencia_id uuid,
  class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  ocorreu_em date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gas_extrato_student_seq_idx ON public.gas_extrato (student_id, seq DESC);
ALTER TABLE public.gas_extrato ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.gas_extrato IS 'Extrato de GÁS (Checkmat Quest). Imutável: correções entram como novos lançamentos. Só service role; sem políticas para authenticated.';

-- Lançamento único e atômico: trava por aluno (saldo consistente) e ignora a chave repetida.
CREATE OR REPLACE FUNCTION public.creditar_gas(
  _student uuid, _origem text, _quantidade integer, _chave text, _descricao text,
  _referencia uuid DEFAULT NULL, _class uuid DEFAULT NULL, _dia date DEFAULT CURRENT_DATE
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _saldo integer;
  _linhas integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('gas:' || _student::text, 0));
  SELECT COALESCE(SUM(quantidade), 0) INTO _saldo FROM public.gas_extrato WHERE student_id = _student;
  INSERT INTO public.gas_extrato (student_id, origem, descricao, quantidade, saldo_apos, chave, referencia_id, class_id, ocorreu_em)
  VALUES (_student, _origem, _descricao, _quantidade, _saldo + _quantidade, _chave, _referencia, _class, _dia)
  ON CONFLICT (chave) DO NOTHING;
  GET DIAGNOSTICS _linhas = ROW_COUNT;
  RETURN _linhas = 1;
END $$;

CREATE OR REPLACE FUNCTION public.gas_ao_registrar_presenca() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    PERFORM public.creditar_gas(NEW.student_id, 'presenca', 10, 'presenca:' || NEW.id::text, 'Presença confirmada', NEW.id, NEW.class_id, NEW.attended_on);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'gas: não creditou a presença %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $$;

-- Presença apagada (correção da recepção): estorna os GÁS que ela deu, uma vez só.
CREATE OR REPLACE FUNCTION public.gas_ao_apagar_presenca() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    IF EXISTS (SELECT 1 FROM public.gas_extrato WHERE chave = 'presenca:' || OLD.id::text) THEN
      PERFORM public.creditar_gas(OLD.student_id, 'estorno', -10, 'estorno:' || OLD.id::text, 'Presença removida', OLD.id, OLD.class_id, OLD.attended_on);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'gas: não estornou a presença %: %', OLD.id, SQLERRM;
  END;
  RETURN OLD;
END $$;

-- Presenças que já existem entram no extrato (só na primeira vez, com o extrato vazio), na ordem em que aconteceram.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.gas_extrato) THEN
    INSERT INTO public.gas_extrato (student_id, origem, descricao, quantidade, saldo_apos, chave, referencia_id, class_id, ocorreu_em)
    SELECT a.student_id, 'presenca', 'Presença confirmada', 10,
           10 * row_number() OVER (PARTITION BY a.student_id ORDER BY a.attended_at, a.id),
           'presenca:' || a.id::text, a.id, a.class_id, a.attended_on
    FROM public.attendance a
    ORDER BY a.attended_at, a.id
    ON CONFLICT (chave) DO NOTHING;
  END IF;
END $$;

DROP TRIGGER IF EXISTS gas_apos_presenca ON public.attendance;
CREATE TRIGGER gas_apos_presenca AFTER INSERT ON public.attendance FOR EACH ROW EXECUTE FUNCTION public.gas_ao_registrar_presenca();
DROP TRIGGER IF EXISTS gas_apos_apagar_presenca ON public.attendance;
CREATE TRIGGER gas_apos_apagar_presenca AFTER DELETE ON public.attendance FOR EACH ROW EXECUTE FUNCTION public.gas_ao_apagar_presenca();

-- Ninguém de fora do servidor mexe no saldo: nem ler direto, nem lançar.
REVOKE ALL ON public.gas_extrato FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.creditar_gas(uuid, text, integer, text, text, uuid, uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gas_ao_registrar_presenca() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gas_ao_apagar_presenca() FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.gas_extrato TO service_role;
GRANT EXECUTE ON FUNCTION public.creditar_gas(uuid, text, integer, text, text, uuid, uuid, date) TO service_role;

NOTIFY pgrst, 'reload schema';
