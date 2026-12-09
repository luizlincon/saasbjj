import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { idDoVisitante } from "@/lib/afiliado-ref";
import { capturarOrigem, iniciarPixel, montarRastreio, paginaTemPixel, registrarVisita } from "@/lib/rastreio";
import { pixelPublicoFn, registrarVisitaFn } from "@/services/rastreio.functions";

/**
 * Pixel do Meta nas páginas PÚBLICAS (landing, matrícula, aula experimental, loja). Guarda a origem do anúncio (UTM/clique) em todas
 * elas, conta a visita de quem chegou por link de anúncio (topo do funil) e só carrega o Pixel se ele estiver configurado em
 * Tráfego pago. Não renderiza nada. Falha em silêncio: nunca atrapalha a página.
 */
export function PixelMeta() {
  const caminho = useRouterState({ select: (s) => s.location.pathname });
  const buscarPixel = useServerFn(pixelPublicoFn);
  const contarVisita = useServerFn(registrarVisitaFn);

  useEffect(() => {
    if (!paginaTemPixel(caminho)) return;
    let cancelado = false;
    // Só a visita que CHEGOU com UTM/anúncio na URL conta (navegar depois dentro do site não conta de novo).
    if (capturarOrigem(window.location.href)) {
      void contarVisita({ data: { visitante: idDoVisitante(), rastreio: montarRastreio() } }).catch(() => undefined);
    }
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
  }, [caminho, buscarPixel, contarVisita]);

  return null;
}
