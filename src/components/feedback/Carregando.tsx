import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** Carregando: indicador girando e um texto (também para leitores de tela). Sem movimento para quem desativou animações. */
export function Carregando({ className, rotulo = "Carregando…" }: { className?: string; rotulo?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn("inline-flex flex-col items-center gap-3", className)}>
      <Loader2 className="h-8 w-8 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
      <span className="text-xs text-muted-foreground">{rotulo}</span>
    </div>
  );
}
