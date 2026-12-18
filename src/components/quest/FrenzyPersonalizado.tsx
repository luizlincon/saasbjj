import { useId } from "react";
import { coresDaFaixa, GRAU_MAXIMO, type Belt } from "@/lib/checkmat";
import { camadasDoGorila, QUADRO, type ItemVisual } from "@/lib/quest-visual";
import { ArteDoItem } from "./arte-itens";

/**
 * Geometria da faixa NO FRENZY (quadro 441×720). O Flowzinho já vem com uma faixa branca desenhada; aqui ela é recolorida pela faixa REAL do
 * aluno com mistura "multiplicar" (o branco assume a cor e o sombreado 3D original continua), recortada no contorno da faixa.
 */
export const FAIXA_NO_FRENZY = {
  /** Contorno da faixa (volta na cintura, nó e as duas pontas). */
  contorno:
    "M120 424 Q150 421 184 424 Q212 428 232 432 Q240 427 262 430 Q272 436 278 446 Q308 452 336 462 L342 472 L336 482 Q304 478 274 472 L238 473 Q212 468 184 463 Q150 459 121 461 Z M228 469 L260 475 L216 517 L190 547 L158 538 L194 500 Z M262 470 L286 468 L312 494 L318 502 L302 514 L280 498 Z",
  /** Linha central, para a listra das faixas infantis bicolores. */
  centro: "M122 442 Q178 441 232 448 M276 452 Q306 457 338 468",
  /** Ponteira preta da ponta direita: centro, rotação (graus) e tamanho, onde ficam as marcas dos graus. */
  ponteira: { x: 322, y: 524, giro: -14, largura: 26, altura: 40 },
} as const;

const CAMADA = "absolute inset-0 h-full w-full";

/**
 * O Flowzinho vestido: imagem base (441×720) com as camadas empilhadas no MESMO quadro. Ordem: [capa atrás] → Flowzinho → itens da frente
 * (kimono, patch, broche, comemorativo, acessório, óculos, chapéu) → **faixa real do aluno, sempre por último**. Por isso nenhum item cobre
 * ou troca a faixa e os graus: eles vêm de `faixa` e `grau`, nunca dos itens.
 */
export function FrenzyPersonalizado({
  faixa,
  grau,
  itens,
  className = "",
  alt = "Flowzinho, o gorila mascote da FlowFight Academy",
}: {
  faixa: Belt;
  grau: number;
  itens: readonly ItemVisual[];
  className?: string;
  alt?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { atras, frente } = camadasDoGorila(itens);
  const { base, listra } = coresDaFaixa(faixa);
  const graus = Math.min(GRAU_MAXIMO, Math.max(0, Math.floor(grau)));
  const viewBox = `0 0 ${QUADRO.largura} ${QUADRO.altura}`;
  const p = FAIXA_NO_FRENZY.ponteira;
  const recolore = faixa !== "branca";

  return (
    <div
      className={`relative ${className}`}
      style={{ aspectRatio: `${QUADRO.largura} / ${QUADRO.altura}`, isolation: "isolate" }}
      data-gorila
    >
      <svg
        viewBox={viewBox}
        className={CAMADA}
        style={{ overflow: "visible" }}
        aria-hidden
        data-camada="atras"
      >
        {atras.map((i) => (
          <ArteDoItem key={i.id} item={i} />
        ))}
      </svg>

      <img
        src="/checkmat-quest/frenzy.webp"
        alt={alt}
        width={QUADRO.largura}
        height={QUADRO.altura}
        decoding="async"
        fetchPriority="high"
        draggable={false}
        className="relative block h-full w-full"
      />

      <svg
        viewBox={viewBox}
        className={CAMADA}
        style={{ overflow: "visible" }}
        aria-hidden
        data-camada="frente"
      >
        {frente.map((i) => (
          <ArteDoItem key={i.id} item={i} />
        ))}
      </svg>

      {/* Faixa real, parte 1: a cor (multiplicar sobre a faixa branca do Flowzinho). */}
      {recolore && (
        <svg
          viewBox={viewBox}
          className={CAMADA}
          style={{ mixBlendMode: "multiply" }}
          aria-hidden
          data-camada="faixa-cor"
        >
          <defs>
            <clipPath id={`faixa-${id}`}>
              <path d={FAIXA_NO_FRENZY.contorno} />
            </clipPath>
          </defs>
          <g clipPath={`url(#faixa-${id})`}>
            <rect x="0" y="380" width={QUADRO.largura} height="220" fill={base} />
            {listra && (
              <path
                d={FAIXA_NO_FRENZY.centro}
                fill="none"
                stroke={listra}
                strokeWidth="13"
                strokeLinecap="round"
              />
            )}
          </g>
        </svg>
      )}

      {/* Faixa real, parte 2 (sempre a última camada): as marcas dos graus na ponteira. */}
      <svg viewBox={viewBox} className={CAMADA} aria-hidden data-camada="faixa">
        <g transform={`translate(${p.x} ${p.y}) rotate(${p.giro})`}>
          {/* Listras horizontais empilhadas ao longo da ponteira (como a fita dos graus no kimono de verdade). */}
          {Array.from({ length: GRAU_MAXIMO }, (_, n) => {
            const passo = (p.altura - 10) / GRAU_MAXIMO;
            return (
              <rect
                key={n}
                x={-p.largura / 2 + 3}
                y={-p.altura / 2 + 5 + n * passo}
                width={p.largura - 6}
                height={passo - 3}
                rx="1.5"
                fill={n < graus ? "#fff" : "rgba(255,255,255,0.12)"}
                data-grau={n < graus ? "aceso" : "apagado"}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}
