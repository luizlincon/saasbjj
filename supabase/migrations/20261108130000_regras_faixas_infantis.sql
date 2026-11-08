-- Regras iniciais das faixas infantis intermediárias. São valores de partida (25 aulas / 3 meses):
-- a administração ajusta em Regras de faixa. Não altera regras já cadastradas.
INSERT INTO public.graduation_rules (belt, aulas_para_proxima, meses_minimos) VALUES
  ('cinza_e_branca', 25, 3), ('cinza_e_preta', 25, 3),
  ('amarela_e_branca', 25, 3), ('amarela_e_preta', 25, 3),
  ('laranja_e_branca', 25, 3), ('laranja_e_preta', 25, 3),
  ('verde_e_branca', 25, 3), ('verde_e_preta', 25, 3)
ON CONFLICT (belt) DO NOTHING;
