import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import ClothingRailHero, { type RailGarment } from "@/components/ui/clothing-rail-hero";
import { money } from "@/lib/format";
import { fotoSemFundo } from "@/lib/foto-sem-fundo";
import type { ProdutoVitrine } from "@/services/loja.server";

const foto = (id: string) => `/api/public/loja-imagem/${id}`;

/** Cor média da peça (só os pixels opacos da foto sem fundo): o lado desenhado da camiseta sai dessa cor. */
function corMedia(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 40;
        const g = c.getContext("2d", { willReadFrequently: true });
        if (!g) return resolve(null);
        g.drawImage(img, 0, 0, 40, 40);
        const d = g.getImageData(0, 0, 40, 40).data;
        let r = 0, gr = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          if ((d[i + 3] ?? 0) < 200) continue;
          r += d[i] ?? 0; gr += d[i + 1] ?? 0; b += d[i + 2] ?? 0; n++;
        }
        resolve(n > 20 ? `rgb(${Math.round(r / n)}, ${Math.round(gr / n)}, ${Math.round(b / n)})` : null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * A arara da vitrine: as camisetas reais da loja (foto sem fundo, preço na etiqueta). O detalhe da arara não tem link,
 * então, com a peça aberta, o botão "Ver disponibilidade" (página do produto) fica fixo por cima dele.
 */
export function AraraLoja({ produtos: recebidos }: { produtos: ProdutoVitrine[] }) {
  // A vitrine entrega um array novo a cada render: a arara só pode ser refeita quando o conteúdo muda de verdade.
  const chave = recebidos.map((p) => `${p.id}:${p.nome}:${p.preco}:${p.esgotado}:${p.imagens.join(",")}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const produtos = useMemo(() => recebidos, [chave]);
  const [prontas, setProntas] = useState<Record<string, string>>({});
  const [cores, setCores] = useState<Record<string, string>>({});
  const [toque, setToque] = useState(false);
  useEffect(() => setToque(window.matchMedia("(hover: none)").matches), []);
  const [aberta, setAberta] = useState<number | null>(null);

  useEffect(() => {
    let vivo = true;
    for (const p of produtos) {
      for (const id of p.imagens.slice(0, 2)) {
        const src = foto(id);
        void fotoSemFundo(src).then((url) => {
          if (!vivo) return;
          setProntas((antes) => (antes[src] === url ? antes : { ...antes, [src]: url }));
          if (id === p.imagens[0]) void corMedia(url).then((cor) => vivo && cor && setCores((antes) => ({ ...antes, [p.id]: cor })));
        });
      }
    }
    return () => {
      vivo = false;
    };
  }, [produtos]);

  const itens = useMemo<RailGarment[]>(
    () =>
      produtos.map((p) => {
        const [frente, verso] = p.imagens;
        const url = (id: string | undefined) => (id ? (prontas[foto(id)] ?? foto(id)) : undefined);
        return {
          id: p.id,
          name: p.nome,
          kind: /moletom|hoodie|capuz/i.test(p.nome) ? ("hoodie" as const) : ("tee" as const),
          color: cores[p.id] ?? "#1a1a1a",
          sideArt: true,
          tag: money(p.preco),
          details: [money(p.preco)],
          ...(p.esgotado ? { description: "Esgotado no momento." } : {}),
          ...(frente ? { image: url(frente) as string } : {}),
          ...(verso ? { backImage: url(verso) as string } : {}),
        };
      }),
    [produtos, prontas, cores],
  );

  if (produtos.length === 0) return null;
  const atual = aberta !== null ? produtos[aberta] : undefined;

  return (
    <>
      <ClothingRailHero
        items={itens}
        hanger="wood"
        autoplay
        motion="always"
        startFront={toque}
        caption={toque ? "Toque numa peça para virar. Toque de novo para ver de perto." : "Passe o mouse pela arara e clique numa peça para ver de perto."}
        aria-label="Camisetas"
        onOpenChange={setAberta}
      />
      {atual && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center">
          <Link
            to="/loja/$slug"
            params={{ slug: atual.slug }}
            className="pointer-events-auto rounded-full bg-foreground px-7 py-3 text-[11px] font-semibold uppercase tracking-[0.25em] text-background shadow-lg"
          >
            {atual.esgotado ? "Ver peça" : "Ver disponibilidade"}
          </Link>
        </div>
      )}
    </>
  );
}
