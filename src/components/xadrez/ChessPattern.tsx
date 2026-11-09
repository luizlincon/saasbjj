import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Fundo de tabuleiro em CSS puro (sem imagem). Camada decorativa: fica atrás do conteúdo (o pai precisa de `relative` e o
 * conteúdo de `relative z-10`), nunca recebe clique e é escondida de leitores de tela.
 *
 * - `opacidade`: 0.03 a 0.06 (padrão 0.045). Cor = branco da marca.
 * - `casa`: tamanho de cada casa em px (padrão responsivo).
 * - `esmaecerCentro`: apaga o quadriculado no meio, onde fica o texto (o padrão nunca fica atrás de texto pequeno).
 * - `perspectiva`: inclina o tabuleiro como se estivesse deitado, para o fundo do login.
 */
export function ChessPattern({
  opacidade = 0.045,
  casa,
  esmaecerCentro = true,
  perspectiva = false,
  className,
}: {
  opacidade?: number;
  casa?: number;
  esmaecerCentro?: boolean;
  perspectiva?: boolean;
  className?: string;
}) {
  const estilo = { "--chess-a": String(opacidade), ...(casa ? { "--chess-casa": `${casa}px` } : {}) } as CSSProperties;
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <div
        className={cn("chess-pattern absolute", perspectiva ? "chess-pattern-persp" : "inset-0", esmaecerCentro && "chess-pattern-fade")}
        style={estilo}
      />
    </div>
  );
}
