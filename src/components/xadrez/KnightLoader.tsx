import { cn } from "@/lib/utils";
import { PecaCavalo } from "./Pecas";

/**
 * Carregando: um cavalo salta em "L" por um mini tabuleiro 3x3 (o passeio do cavalo). Sem movimento para quem desativou
 * animações (fica o cavalo parado). Tem texto para leitores de tela.
 */
export function KnightLoader({ className, rotulo = "Carregando…" }: { className?: string; rotulo?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn("inline-flex flex-col items-center gap-2", className)}>
      <div className="knight-board relative h-[72px] w-[72px] overflow-hidden rounded-md border border-border/60" aria-hidden="true">
        <PecaCavalo className="knight-piece absolute left-0 top-0 h-6 w-6 drop-shadow" />
      </div>
      <span className="text-xs text-muted-foreground">{rotulo}</span>
    </div>
  );
}
