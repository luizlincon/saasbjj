import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { vitrineFn } from "@/services/loja.functions";

const item = "block py-3 text-sm font-medium uppercase tracking-[0.2em] hover:opacity-60";

/** Menu lateral da loja (o "hambúrguer"): categorias e volta ao site. Usa a mesma consulta da vitrine (já em cache). */
export function MenuLoja({ aberto, aoMudar }: { aberto: boolean; aoMudar: (a: boolean) => void }) {
  const buscar = useServerFn(vitrineFn);
  const { data } = useQuery({ queryKey: ["loja-vitrine"], queryFn: () => buscar() });
  const categorias = [...new Set((data ?? []).map((p) => p.categoria))];

  return (
    <Sheet open={aberto} onOpenChange={aoMudar}>
      <SheetContent side="left" className="w-[85%] max-w-sm gap-0 p-0">
        <SheetHeader className="p-6 text-left">
          <SheetTitle className="font-sans text-sm font-semibold uppercase tracking-[0.3em]">Loja da academia</SheetTitle>
          <SheetDescription className="sr-only">Categorias da loja e atalhos do site.</SheetDescription>
        </SheetHeader>
        <nav className="px-6" aria-label="Loja" onClick={() => aoMudar(false)}>
          <Link to="/loja" search={{ categoria: undefined }} className={item}>Tudo</Link>
          {categorias.map((c) => (
            <Link key={c} to="/loja" search={{ categoria: c }} className={item}>{c}</Link>
          ))}
          <div className="my-4 border-t border-border" />
          <Link to="/academia" className={item}>Voltar ao site</Link>
          <Link to="/matricula" search={{ plano: "" }} className={item}>Matricule-se</Link>
          <Link to="/aula-experimental" className={item}>Aula experimental</Link>
          <Link to="/cronometro" className={item}>Cronômetro</Link>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
