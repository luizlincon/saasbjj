-- Cupom de MESES PAGOS: N mensalidades de cortesia (nascem pagas, R$ 0,00) e, a partir do mês N+1, a cobrança volta ao normal pelo Asaas.
-- Só vale no cadastro interno (matrícula feita pela equipe); a matrícula pública nunca o aceita (cupom.server.ts).
-- `valor` guarda o número de meses (ex.: 6).

alter table public.cupons drop constraint if exists cupons_tipo_check;
alter table public.cupons add constraint cupons_tipo_check check (tipo in ('percentual', 'valor', 'meses_pagos'));
alter table public.cupons drop constraint if exists cupons_meses_pagos_check;
alter table public.cupons add constraint cupons_meses_pagos_check
  check (tipo <> 'meses_pagos' or (valor = trunc(valor) and valor between 1 and 12));

-- (O cupom de meses pagos é criado por cada academia na tela de cupons.)
