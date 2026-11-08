import { LEGENDA_PIX_AUTOMATICO } from "@/lib/pix-automatico";
import { cn } from "@/lib/utils";

/** Legenda que explica ao aluno como o PIX Automático funciona (texto único em `lib/pix-automatico.ts`). */
export function LegendaPixAutomatico({ compacta = false }: { compacta?: boolean }) {
  return (
    <aside
      className={cn(
        "rounded-lg border border-primary/25 bg-primary/5 p-4 text-left animate-in fade-in slide-in-from-top-2",
        compacta && "text-sm",
      )}
      aria-label={LEGENDA_PIX_AUTOMATICO.titulo}
    >
      <p className="mb-3 text-sm font-semibold text-primary">{LEGENDA_PIX_AUTOMATICO.titulo}</p>
      <ol className="space-y-2.5">
        {LEGENDA_PIX_AUTOMATICO.passos.map((passo, i) => (
          <li key={i} className="flex gap-3 text-xs leading-relaxed text-muted-foreground">
            <span className="num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
              {i + 1}
            </span>
            <span>{passo}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 border-t border-primary/15 pt-3 text-[11px] leading-relaxed text-muted-foreground">
        {LEGENDA_PIX_AUTOMATICO.aviso}
      </p>
    </aside>
  );
}
