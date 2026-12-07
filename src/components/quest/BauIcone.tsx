import type { Raridade } from "@/lib/quest-medalhas";
import { CORES_RARIDADE } from "./raridade";

/** Desenho do baú na cor da raridade. `balancando` treme (some com "reduzir movimento"); `aberto` levanta a tampa e mostra a luz de dentro. */
export function BauIcone({
  raridade,
  aberto = false,
  balancando = false,
  className = "h-20 w-24",
}: {
  raridade: Raridade;
  aberto?: boolean;
  balancando?: boolean;
  className?: string;
}) {
  const [escuro, claro, brilho] = CORES_RARIDADE[raridade] ?? CORES_RARIDADE.bronze;
  return (
    <svg
      viewBox="0 0 96 88"
      aria-hidden
      className={`${className} ${balancando ? "quest-bau-balancar" : ""}`}
      style={{ filter: `drop-shadow(0 6px 14px ${brilho})` }}
    >
      {aberto && <ellipse cx="48" cy="36" rx="34" ry="9" fill="#FFF3B0" opacity="0.95" />}
      <rect x="10" y="38" width="76" height="42" rx="6" fill={escuro} />
      <rect x="10" y="38" width="76" height="12" fill={claro} opacity="0.3" />
      <rect x="10" y="62" width="76" height="4" fill="#000" opacity="0.18" />
      <path
        d={aberto ? "M10 36 L18 6 H78 L86 36 Z" : "M10 38 Q10 14 48 14 Q86 14 86 38 Z"}
        fill={claro}
        stroke={escuro}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <rect
        x="40"
        y="34"
        width="16"
        height="22"
        rx="3"
        fill="#FFD76A"
        stroke="#7A5200"
        strokeWidth="2"
      />
      <circle cx="48" cy="45" r="3" fill="#7A5200" />
    </svg>
  );
}
