-- Imagem do anúncio por upload (galeria ou computador), não por link. O sistema não tem serviço de arquivos: a imagem é um JPEG
-- pequeno (redimensionado no navegador) guardado na própria linha, como a foto de perfil do aluno. Link de imagem de terceiros
-- foi descartado (rastreamento e imagem que some).
alter table public.anuncios drop column if exists imagem_url;
alter table public.anuncios
  add column if not exists imagem_data text
    check (imagem_data is null or (imagem_data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and char_length(imagem_data) <= 200000));

-- A faixa lista os anúncios sem baixar as imagens; só busca a do anúncio que está na tela.
alter table public.anuncios
  add column if not exists tem_imagem boolean generated always as (imagem_data is not null) stored;

notify pgrst, 'reload schema';
