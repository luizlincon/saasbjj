import type { ReactNode } from "react";
import { PecaCavalo } from "./Pecas";
import { ChessPattern } from "./ChessPattern";
import { cn } from "@/lib/utils";

/**
 * Tela cheia de erro com o tema de xadrez. O que aconteceu (`mensagem`) e o botão (`acoes`) ficam sempre visíveis; a frase
 * descontraída (`frase`) é só um complemento e não aparece em telas sérias. `codigo` é discreto, para o suporte; nunca detalhe técnico.
 */
export function EstadoErro({
  titulo,
  mensagem,
  frase,
  acoes,
  codigo,
  className,
}: {
  titulo: string;
  mensagem?: string | undefined;
  frase?: string | undefined;
  acoes: ReactNode;
  codigo?: string | number | undefined;
  className?: string;
}) {
  return (
    <div className={cn("relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4", className)}>
      <ChessPattern />
      <div className="relative z-10 max-w-md text-center">
        <PecaCavalo className="mx-auto mb-3 h-14 w-14 text-primary/80" />
        <h1 className="font-display text-3xl text-foreground sm:text-4xl">{titulo}</h1>
        {mensagem && <p className="mt-3 text-sm text-foreground/90">{mensagem}</p>}
        {frase && <p className="mt-2 text-sm text-muted-foreground">{frase}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">{acoes}</div>
        {codigo !== undefined && <p className="mt-6 text-[11px] text-muted-foreground/60">Código: {codigo}</p>}
      </div>
    </div>
  );
}

export const BOTAO_PRIMARIO =
  "inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90";
export const BOTAO_SECUNDARIO =
  "inline-flex min-h-[44px] items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground";
