-- Anúncio com GIF animado ou vídeo curto ("trailer"), além da imagem normal.
-- `imagem_data` continua sendo o JPEG estático: é a imagem do anúncio comum e, para GIF/vídeo, o quadro de capa (aparece
-- enquanto carrega e para quem pediu menos movimento). A mídia animada fica em `midia_data` (arquivo em base64, como a foto de
-- perfil do aluno: o sistema não tem serviço de arquivos) e só é baixada quando o anúncio vai para a tela.
alter table public.anuncios
  add column if not exists midia_tipo text check (midia_tipo in ('gif', 'video')),
  add column if not exists midia_data text
    check (midia_data is null or (
      midia_data ~ '^data:(image/gif|video/mp4|video/webm);base64,[A-Za-z0-9+/=]+$'
      and char_length(midia_data) <= 7000000
    ));

alter table public.anuncios
  add constraint anuncios_midia_coerente check ((midia_data is null) = (midia_tipo is null)),
  add constraint anuncios_midia_tipo_confere check (
    midia_data is null
    or (midia_tipo = 'gif' and midia_data like 'data:image/gif;%')
    or (midia_tipo = 'video' and midia_data like 'data:video/%')
  ),
  -- Toda mídia animada precisa de capa (imagem estática).
  add constraint anuncios_midia_com_capa check (midia_data is null or imagem_data is not null);

alter table public.anuncios
  add column if not exists tem_midia boolean generated always as (midia_data is not null) stored;

notify pgrst, 'reload schema';
