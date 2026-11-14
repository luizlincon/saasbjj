import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { fotoSemFundo } from "@/lib/foto-sem-fundo";

/** `<img>` de foto da loja que, no navegador, troca a foto pela versão PNG sem fundo. Até lá (e no SSR) mostra a original. */
export function FotoLoja({ src, ...resto }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const [pronta, setPronta] = useState<{ de: string; url: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    void fotoSemFundo(src).then((url) => {
      if (vivo) setPronta({ de: src, url });
    });
    return () => {
      vivo = false;
    };
  }, [src]);
  // eslint-disable-next-line jsx-a11y/alt-text
  return <img {...resto} src={pronta?.de === src ? pronta.url : src} />;
}
