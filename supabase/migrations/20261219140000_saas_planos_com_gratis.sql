-- Planos do SaaS (versão atual): Inicial GRÁTIS até 10 alunos, Star R$ 15,99 até 25, Pro R$ 39,99 até 50, Ilimitado R$ 49,99.
-- Os códigos antigos continuam (inicial, pro, ilimitado); 'star' é novo.
INSERT INTO public.saas_planos (codigo, nome, preco_centavos, limite_alunos, ordem) VALUES
  ('inicial',   'Inicial',   0,    10,   1),
  ('star',      'Star',      1599, 25,   2),
  ('pro',       'Pro',       3999, 50,   3),
  ('ilimitado', 'Ilimitado', 4999, NULL, 4)
ON CONFLICT (codigo) DO UPDATE SET
  nome = EXCLUDED.nome,
  preco_centavos = EXCLUDED.preco_centavos,
  limite_alunos = EXCLUDED.limite_alunos,
  ordem = EXCLUDED.ordem,
  ativo = true;
