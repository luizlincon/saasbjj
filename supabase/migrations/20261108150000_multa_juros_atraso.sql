-- Multa e juros de mora por atraso, configuráveis. Valem para as cobranças novas e vão para o Asaas, que calcula e
-- mostra o valor atualizado ao cliente no PIX/boleto vencido. Limites legais para contrato de consumo:
-- multa até 2% (única) e juros até 1% ao mês.
ALTER TABLE public.academy_settings
  ADD COLUMN IF NOT EXISTS multa_percent numeric(5,2) NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS juros_mensal_percent numeric(5,2) NOT NULL DEFAULT 1;

ALTER TABLE public.academy_settings
  DROP CONSTRAINT IF EXISTS academy_settings_multa_check,
  ADD CONSTRAINT academy_settings_multa_check CHECK (multa_percent >= 0 AND multa_percent <= 2),
  DROP CONSTRAINT IF EXISTS academy_settings_juros_check,
  ADD CONSTRAINT academy_settings_juros_check CHECK (juros_mensal_percent >= 0 AND juros_mensal_percent <= 1);
