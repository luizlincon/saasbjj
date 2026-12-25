-- Recebimento pelo FlowFight: o dinheiro dos alunos entra na conta da plataforma e sai por Pix para o dono da academia.
-- Dados do dono (nome, CPF, chave Pix). Só o servidor lê e grava: sem política para o navegador.
CREATE TABLE IF NOT EXISTS public.academia_recebimento (
  academia_id UUID PRIMARY KEY DEFAULT public.academia_para_insercao() REFERENCES public.academias(id) ON DELETE CASCADE,
  nome TEXT NOT NULL CHECK (char_length(nome) BETWEEN 5 AND 120),
  cpf TEXT NOT NULL CHECK (cpf ~ '^[0-9]{11}$'),
  pix_tipo TEXT NOT NULL CHECK (pix_tipo IN ('CPF', 'CNPJ', 'EMAIL', 'PHONE', 'EVP')),
  pix_chave TEXT NOT NULL CHECK (char_length(pix_chave) BETWEEN 5 AND 140),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_por UUID
);
ALTER TABLE public.academia_recebimento ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.academia_recebimento FROM anon, authenticated;
GRANT ALL ON public.academia_recebimento TO service_role;

-- O serviço de repasse marca 'incerto' (transferência que PODE ter saído), mas a restrição antiga recusava esse status.
ALTER TABLE public.repasses DROP CONSTRAINT IF EXISTS repasses_status_check;
ALTER TABLE public.repasses ADD CONSTRAINT repasses_status_check
  CHECK (status IN ('em_andamento', 'enviado', 'concluido', 'falhou', 'sem_valor', 'incerto'));
