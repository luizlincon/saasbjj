import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { capturarOrigem, iniciarPixel, paginaTemPixel, registrarVisita } from "@/lib/rastreio";
import { pixelPublicoFn } from "@/services/rastreio.functions";

/**
 * Pixel do Meta nas páginas PÚBLICAS (landing, matrícula, aula experimental, loja). Guarda a origem do anúncio (UTM/clique) em todas
 * elas e só carrega o Pixel se ele estiver configurado em Tráfego pago. Não renderiza nada. Falha em silêncio: nunca atrapalha a página.
 */
export function PixelMeta() {
  const caminho = useRouterState({ select: (s) => s.location.pathname });
  const buscarPixel = useServerFn(pixelPublicoFn);

  useEffect(() => {
    if (!paginaTemPixel(caminho)) return;
    let cancelado = false;
    capturarOrigem(window.location.href);
    void buscarPixel()
      .then((r) => {
        if (cancelado || !r.pixelId) return;
        iniciarPixel(r.pixelId);
        registrarVisita();
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [caminho, buscarPixel]);

  return null;
}
