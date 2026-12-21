-- Webhook do Asaas fora de ordem: um PAYMENT_OVERDUE reenviado depois do PAYMENT_RECEIVED da mesma
-- fatura recolocava a academia como inadimplente (e em 7 dias ela era suspensa estando em dia).
-- Guardamos a ultima fatura paga para ignorar o atraso dessa mesma fatura.
alter table public.academia_assinaturas add column if not exists ultimo_pagamento_id text;
