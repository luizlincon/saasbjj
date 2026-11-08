-- Faixas infantis intermediárias (Cinza e Branca, ..., Verde e Preta). Só valores novos no enum:
-- ALTER TYPE ... ADD VALUE não pode ser usado na mesma transação, por isso as regras ficam na migration seguinte.
ALTER TYPE public.belt_color ADD VALUE IF NOT EXISTS 'cinza_e_branca';
ALTER TYPE public.belt_color ADD VALUE IF NOT EXISTS 'cinza_e_preta';
ALTER TYPE public.belt_color ADD VALUE IF NOT EXISTS 'amarela_e_branca';
ALTER TYPE public.belt_color ADD VALUE IF NOT EXISTS 'amarela_e_preta';
ALTER TYPE public.belt_color ADD VALUE IF NOT EXISTS 'laranja_e_branca';
ALTER TYPE public.belt_color ADD VALUE IF NOT EXISTS 'laranja_e_preta';
ALTER TYPE public.belt_color ADD VALUE IF NOT EXISTS 'verde_e_branca';
ALTER TYPE public.belt_color ADD VALUE IF NOT EXISTS 'verde_e_preta';
