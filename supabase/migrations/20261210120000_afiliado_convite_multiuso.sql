-- Convite de afiliado para VÁRIAS pessoas: o mesmo link serve a todas; cada cadastro cria um afiliado novo (código próprio),
-- pendente até a administração aprovar. Link de uso único continua como antes (multiuso = false).
alter table public.afiliado_convites add column if not exists multiuso boolean not null default false;
