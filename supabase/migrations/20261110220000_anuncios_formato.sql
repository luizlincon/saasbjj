-- Formato "banner completo": a imagem já traz o texto e ocupa a faixa inteira (sem título, texto e botão por cima).
-- Título vira só o nome interno (a administração reconhece o anúncio na lista); o texto pode ficar vazio nesse formato.
-- Opcional: versão da imagem para celular (a faixa larga fica ilegível em tela estreita).
alter table public.anuncios
  add column if not exists formato text not null default 'padrao' check (formato in ('padrao', 'banner')),
  add column if not exists imagem_celular_data text
    check (imagem_celular_data is null or (imagem_celular_data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and char_length(imagem_celular_data) <= 400000));

alter table public.anuncios
  add column if not exists tem_imagem_celular boolean generated always as (imagem_celular_data is not null) stored;

-- Texto: até 240; no formato padrão continua exigindo ao menos 3 caracteres.
alter table public.anuncios drop constraint if exists anuncios_texto_check;
alter table public.anuncios add constraint anuncios_texto_check check (char_length(texto) <= 240);
alter table public.anuncios add constraint anuncios_texto_padrao check (formato = 'banner' or char_length(texto) >= 3);

-- Imagem: o banner largo pode ter até 400 mil caracteres (a imagem comum segue em 200 mil, conferido pelo sistema).
alter table public.anuncios drop constraint if exists anuncios_imagem_data_check;
alter table public.anuncios add constraint anuncios_imagem_data_check
  check (imagem_data is null or (imagem_data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and char_length(imagem_data) <= 400000));
alter table public.anuncios add constraint anuncios_imagem_padrao check (formato = 'banner' or imagem_data is null or char_length(imagem_data) <= 200000);

-- Banner completo precisa de imagem; a versão de celular só existe no banner.
alter table public.anuncios add constraint anuncios_banner_com_imagem check (formato = 'padrao' or imagem_data is not null);
alter table public.anuncios add constraint anuncios_celular_so_banner check (imagem_celular_data is null or formato = 'banner');

notify pgrst, 'reload schema';
