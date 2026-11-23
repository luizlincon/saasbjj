import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { GavetaCarrinho } from "@/components/loja/GavetaCarrinho";
import { LojaContexto } from "@/components/loja/LojaContexto";
import { MenuLoja } from "@/components/loja/MenuLoja";
import { quantidadeNoCarrinho } from "@/lib/loja";
import { useCarrinho } from "@/lib/loja-carrinho";

export const Route = createFileRoute("/loja")({
  head: () => ({
    meta: [
      { title: "+Progressive Shop — Kimonos, camisetas e acessórios" },
      { name: "description", content: "Loja oficial da Progressive Jiu-Jitsu · Checkmat Planaltina. Pague com PIX: receba em casa ou retire na academia." },
    ],
  }),
  component: LojaLayout,
});

/**
 * Fundo branco só na loja. O <style> sai junto com o HTML do servidor (sem piscar escuro antes de carregar), vale também para
 * gavetas e avisos (que ficam fora da página) e some ao deixar a loja.
 */
const TEMA_LOJA = `:root:root{--background: oklch(1 0 0); --foreground: oklch(0.16 0 0); --card: oklch(1 0 0); --card-foreground: oklch(0.16 0 0); --popover: oklch(1 0 0); --popover-foreground: oklch(0.16 0 0); --primary: oklch(0.16 0 0); --primary-foreground: oklch(1 0 0); --secondary: oklch(0.97 0 0); --secondary-foreground: oklch(0.16 0 0); --muted: oklch(0.5 0 0); --muted-foreground: oklch(0.45 0 0); --accent: oklch(0.16 0 0); --accent-foreground: oklch(1 0 0); --surface: oklch(0.973 0 0); --surface-foreground: oklch(0.16 0 0); --border: oklch(0 0 0 / 14%); --input: oklch(0 0 0 / 25%); --ring: oklch(0.16 0 0); color-scheme:light}`;

function LojaLayout() {
  const [aberta, setAberta] = useState(false);
  const [menu, setMenu] = useState(false);
  const n = quantidadeNoCarrinho(useCarrinho());
  const ctx = useMemo(() => ({ abrirCarrinho: () => setAberta(true) }), []);

  return (
    <LojaContexto.Provider value={ctx}>
      <style>{TEMA_LOJA}</style>
      <div className="min-h-screen bg-background text-foreground">
        <div className="border-b border-border px-5 py-2 text-center sm:px-10">
          <Link to="/" className="text-[11px] font-medium uppercase tracking-[0.25em] text-muted-foreground hover:text-foreground">
            ← Voltar para o início
          </Link>
        </div>
        <header className="sticky top-0 z-40 bg-background/95 backdrop-blur">
          <div className="mx-auto grid h-20 max-w-[1600px] grid-cols-[1fr_auto_1fr] items-center px-5 sm:px-10">
            <button type="button" onClick={() => setMenu(true)} aria-label="Abrir menu" className="-ml-2 flex h-11 w-11 flex-col items-start justify-center gap-[7px] pl-2">
              <span className="block h-[2px] w-7 bg-foreground" />
              <span className="block h-[2px] w-7 bg-foreground" />
              <span className="block h-[2px] w-7 bg-foreground" />
            </button>
            <Link to="/loja" search={{ categoria: undefined }} className="font-sans text-[15px] font-semibold uppercase tracking-[0.32em] sm:text-2xl" aria-label="+Progressive Shop">
              +Progressive Shop
            </Link>
            <button type="button" onClick={() => setAberta(true)} className="justify-self-end text-[13px] font-medium uppercase tracking-[0.12em] sm:text-base" aria-label={`Carrinho, ${n} ${n === 1 ? "item" : "itens"}`}>
              Cart{n > 0 ? ` (${n})` : ""}
            </button>
          </div>
        </header>

        <Outlet />

        <footer className="mt-28 border-t border-border px-6 py-12 text-center text-[11px] uppercase tracking-[0.25em] text-muted-foreground">
          <p>Entrega em casa nas peças marcadas · demais itens: retirada na academia (St. Tradicional, Q 75 · Planaltina - DF)</p>
          <p className="mt-3 normal-case tracking-normal">Pagamento por PIX. Dúvidas? Chame a gente no WhatsApp.</p>
        </footer>

        <MenuLoja aberto={menu} aoMudar={setMenu} />
        <GavetaCarrinho aberta={aberta} aoMudar={setAberta} />
      </div>
    </LojaContexto.Provider>
  );
}
