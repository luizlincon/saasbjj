-- Planos definitivos do SaaS (substituem os preços provisórios da migration anterior).
-- Inicial: R$ 9,99 até 10 alunos | Pro: R$ 24,99 até 20 alunos | Ilimitado: R$ 49,90.
-- Os códigos não mudam (as assinaturas existentes continuam apontando para eles).
INSERT INTO public.saas_planos (codigo, nome, preco_centavos, limite_alunos, ordem) VALUES
  ('inicial',   'Inicial',   999,  10,   1),
  ('pro',       'Pro',       2499, 20,   2),
  ('ilimitado', 'Ilimitado', 4990, NULL, 3)
ON CONFLICT (codigo) DO UPDATE SET
  nome = EXCLUDED.nome,
  preco_centavos = EXCLUDED.preco_centavos,
  limite_alunos = EXCLUDED.limite_alunos,
  ordem = EXCLUDED.ordem,
  ativo = true;
