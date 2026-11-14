import type { CSSProperties } from "react";
import { PecaCavalo, PecaPeao, PecaRei, PecaTorre } from "@/components/xadrez/Pecas";
import { cn } from "@/lib/utils";

/**
 * Peças de xadrez flutuando no fundo das seções, nos cantos, bem suaves (decorativas: nunca recebem clique nem leitor de tela).
 * Flutuam sozinhas e se deslocam em ritmos diferentes ao rolar (`data-cn-par`, ver Cinema.tsx), como se estivessem em camadas.
 *
 * Legibilidade: ficam ATRÁS do conteúdo (a seção precisa de `relative overflow-hidden` e o conteúdo de `relative z-10`), em branco
 * com 5 a 10% de opacidade, e cortadas pela borda da seção (sem criar rolagem lateral). No celular são menores e há menos delas.
 */

export function PecaRainha({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="currentColor" aria-hidden="true" focusable="false">
      {[14, 23, 32, 41, 50].map((x, i) => (
        <circle key={x} cx={x} cy={i === 2 ? 6 : i % 2 === 0 ? 14 : 9} r="3.4" />
      ))}
      <path d="M12 19 20 40h24l8-21-10 10-10-14-10 14Z" />
      <path d="M22 40h20c0 7 3 11 7 14H15c4-3 7-7 7-14Z" />
      <rect x="13" y="54" width="38" height="6" rx="2.5" />
    </svg>
  );
}

const PECAS = { cavalo: PecaCavalo, peao: PecaPeao, rei: PecaRei, rainha: PecaRainha, torre: PecaTorre } as const;
export type NomeDaPeca = keyof typeof PECAS;

export function PecaFlutuante({
  peca,
  className,
  par = 0.1,
  duracao = 9,
  atraso = 0,
  giro = 5,
  claro = 0.08,
}: {
  peca: NomeDaPeca;
  /** Posição e tamanho (classes do Tailwind, já com as variações para celular e computador). */
  className: string;
  /** Quanto se desloca ao rolar: positivo sobe mais devagar que a página, negativo desce. */
  par?: number;
  /** Segundos de um vai e vem da flutuação. */
  duracao?: number;
  atraso?: number;
  /** Graus de inclinação de um lado ao outro. */
  giro?: number;
  /** Opacidade da peça (0 a 1). */
  claro?: number;
}) {
  const Peca = PECAS[peca];
  const estilo = { "--dur": `${duracao}s`, "--atr": `${atraso}s`, "--r0": `${-giro}deg`, "--r1": `${giro}deg`, opacity: claro } as CSSProperties;
  return (
    <div aria-hidden="true" data-cn-par={par} data-peca={peca} data-claro={claro} data-dur={duracao} data-atr={atraso} data-giro={giro} className={cn("pointer-events-none absolute z-0 select-none", className)} style={estilo}>
      {/* A caixa de fora fica parada (é medida ao rolar); a de dentro desliza; a mais interna flutua */}
      <div className="h-full w-full">
        <div className="cn-flutua cn-svg h-full w-full">
          <Peca className="h-full w-full text-foreground" />
        </div>
      </div>
    </div>
  );
}
