import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import ClothingRailHero, { type RailGarment } from "@/components/ui/clothing-rail-hero";
import { money } from "@/lib/format";
import { fotoSemFundo } from "@/lib/foto-sem-fundo";
import type { ProdutoVitrine } from "@/services/loja.server";

const foto = (id: string) => `/api/public/loja-imagem/${id}`;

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
  const [aberta, setAberta] = useState<number | null>(null);

  useEffect(() => {
    let vivo = true;
    for (const p of produtos) {
      for (const id of p.imagens.slice(0, 2)) {
        const src = foto(id);
        void fotoSemFundo(src).then((url) => {
          if (vivo) setProntas((antes) => (antes[src] === url ? antes : { ...antes, [src]: url }));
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
          kind: "tee" as const,
          tag: money(p.preco),
          details: [money(p.preco)],
          ...(p.esgotado ? { description: "Esgotado no momento." } : {}),
          ...(frente ? { image: url(frente) as string } : {}),
          ...(verso ? { backImage: url(verso) as string } : {}),
        };
      }),
    [produtos, prontas],
  );

  if (produtos.length === 0) return null;
  const atual = aberta !== null ? produtos[aberta] : undefined;

  return (
    <>
      <ClothingRailHero
        items={itens}
        hanger="wood"
        autoplay={false}
        caption="Passe o mouse pela arara e clique numa peça para ver de perto."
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
