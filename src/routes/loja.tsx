import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ShoppingBag } from "lucide-react";
import { GavetaCarrinho } from "@/components/loja/GavetaCarrinho";
import { LojaContexto } from "@/components/loja/LojaContexto";
import { quantidadeNoCarrinho } from "@/lib/loja";
import { useCarrinho } from "@/lib/loja-carrinho";

export const Route = createFileRoute("/loja")({
  head: () => ({
    meta: [
      { title: "+Progressive Shop — Kimonos, camisetas e acessórios" },
      { name: "description", content: "Loja oficial da Progressive Jiu-Jitsu · Checkmat Planaltina. Pague com PIX e retire na academia." },
    ],
  }),
  component: LojaLayout,
});

function LojaLayout() {
  const [aberta, setAberta] = useState(false);
  const n = quantidadeNoCarrinho(useCarrinho());
  const ctx = useMemo(() => ({ abrirCarrinho: () => setAberta(true) }), []);

  return (
    <LojaContexto.Provider value={ctx}>
      <div className="min-h-screen bg-background text-foreground">
        <header className="sticky top-0 z-40 border-b border-border/20 bg-background/90 backdrop-blur-md">
          <div className="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6">
            <Link to="/" className="text-xs font-medium uppercase tracking-[0.25em] text-muted-foreground hover:text-foreground">
              ← Site
            </Link>
            <Link to="/loja" className="font-display text-lg uppercase tracking-[0.3em] sm:text-2xl" aria-label="+Progressive Shop">
              +Progressive Shop
            </Link>
            <button type="button" onClick={() => setAberta(true)} className="flex items-center justify-end gap-2 text-xs font-medium uppercase tracking-[0.25em] hover:opacity-80" aria-label={`Carrinho, ${n} ${n === 1 ? "item" : "itens"}`}>
              <ShoppingBag className="h-5 w-5" />
              <span className="hidden sm:inline">Carrinho</span>
              {n > 0 && <span className="flex h-5 min-w-5 items-center justify-center bg-accent px-1 text-[11px] font-bold text-accent-foreground">{n}</span>}
            </button>
          </div>
        </header>

        <Outlet />

        <footer className="mt-24 border-t border-border/20 px-6 py-12 text-center text-xs uppercase tracking-[0.25em] text-muted-foreground">
          <p>Retirada na academia · St. Tradicional, Q 75 · Planaltina - DF</p>
          <p className="mt-3 normal-case tracking-normal">Pagamento por PIX. Dúvidas? Chame a gente no WhatsApp.</p>
        </footer>

        <GavetaCarrinho aberta={aberta} aoMudar={setAberta} />
      </div>
    </LojaContexto.Provider>
  );
}
