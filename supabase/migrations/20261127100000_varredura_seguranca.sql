-- Varredura geral de 2026-11-27: correções de segurança e de consistência que precisam do banco.

-- ============================================================ repasse: transferência em dúvida
-- Tempo esgotado ao pedir a transferência: ela PODE ter saído. O repasse fica "incerto" (sem nova tentativa automática) até
-- alguém conferir no Asaas; a validação de saque só aprova repasse "em_andamento"/"enviado", então "incerto" nunca é aprovado.
-- Só se o repasse automático já foi instalado (a tabela `repasses` vem da migração 20261117120000).
DO $$
BEGIN
  IF to_regclass('public.repasses') IS NOT NULL THEN
    ALTER TABLE public.repasses DROP CONSTRAINT IF EXISTS repasses_status_check;
    ALTER TABLE public.repasses ADD CONSTRAINT repasses_status_check
      CHECK (status IN ('em_andamento', 'enviado', 'concluido', 'falhou', 'sem_valor', 'incerto'));
  END IF;
END
$$;

-- ============================================================ perfil: o próprio usuário não troca e-mail nem CPF
-- Gravar o CPF/e-mail de outra pessoa no próprio perfil travava o "esqueci a senha" dela (cadastro ambíguo = nada enviado).
-- CPF só pode ser preenchido se estiver vazio; e-mail e id não mudam pelo próprio usuário (a administração continua podendo).
DROP TRIGGER IF EXISTS t_proteger_profiles_upd ON public.profiles;
CREATE TRIGGER t_proteger_profiles_upd BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.proteger_colunas_do_proprio_cadastro('id', 'email', 'created_at', '?cpf');


-- ============================================================ Clube do Kimono: sorteio sem margem de escolha
-- 1) No rascunho, número, data/hora, referência e grupo não mudam: errou, anula (com motivo) e registra outro.
-- 2) A referência fica reservada mesmo depois de anulada (não dá para "tentar de novo" o mesmo concurso com outra hora).
-- 3) A unicidade do vencedor vale só para apuração homologada (dois rascunhos não travam com erro técnico).
CREATE OR REPLACE FUNCTION public.consortium_rascunho_imutavel()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status = 'rascunho' AND (NEW.lottery_number IS DISTINCT FROM OLD.lottery_number
      OR NEW.drawn_at IS DISTINCT FROM OLD.drawn_at
      OR NEW.reference IS DISTINCT FROM OLD.reference
      OR NEW.group_id IS DISTINCT FROM OLD.group_id) THEN
    RAISE EXCEPTION 'O rascunho não pode ser alterado: anule informando o motivo e registre outra apuração.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_consortium_draws_rascunho ON public.consortium_draws;
CREATE TRIGGER t_consortium_draws_rascunho BEFORE UPDATE ON public.consortium_draws
  FOR EACH ROW EXECUTE FUNCTION public.consortium_rascunho_imutavel();

DROP INDEX IF EXISTS public.consortium_draws_referencia_uidx;
CREATE UNIQUE INDEX consortium_draws_referencia_uidx ON public.consortium_draws (group_id, lower(btrim(reference)));

DROP INDEX IF EXISTS public.consortium_draws_vencedor_uidx;
CREATE UNIQUE INDEX consortium_draws_vencedor_uidx
  ON public.consortium_draws (winner_member_id) WHERE winner_member_id IS NOT NULL AND status = 'homologada';
