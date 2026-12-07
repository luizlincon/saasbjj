import { money } from "@/lib/format";
import { percentualDeDesconto, precoOriginalValido } from "@/lib/loja";
import { cn } from "@/lib/utils";

/**
 * Preço na vitrine. Em oferta mostra o valor antigo riscado, o preço atual e o percentual; o que se paga é sempre `preco`
 * (o servidor cobra pelo banco, nunca pelo que está na tela).
 */
export function PrecoLoja({ preco, original, aPartirDe, selo, className }: { preco: number; original?: number | null | undefined; aPartirDe?: boolean; selo?: boolean; className?: string }) {
  const antigo = precoOriginalValido(original, preco);
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}>
      {aPartirDe && <span className="text-[0.85em] opacity-70">a partir de</span>}
      {antigo !== null && (
        <s className="text-muted-foreground" aria-label={`de ${money(antigo)}`}>
          {money(antigo)}
        </s>
      )}
      <span className={cn(antigo !== null && "font-semibold")}>{money(preco)}</span>
      {antigo !== null && selo !== false && (
        <span className="rounded-sm bg-foreground px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-background">-{percentualDeDesconto(antigo, preco)}%</span>
      )}
    </span>
  );
}
