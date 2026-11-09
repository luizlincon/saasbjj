import { useId } from "react";

/** Peças de xadrez (SVG, iguais em qualquer aparelho) para a escolha Adulto / Kids da matrícula. */

function Defs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="0.55" stopColor="#f1f1f1" />
        <stop offset="1" stopColor="#b9b9b9" />
      </linearGradient>
    </defs>
  );
}

const TRACO = { stroke: "#8c8c8c", strokeWidth: 1.5, strokeLinejoin: "round" } as const;

/** Corpo comum: gola, tronco e base. */
function Corpo({ fill, topo, base }: { fill: string; topo: number; base: number }) {
  return (
    <g fill={fill} {...TRACO}>
      <rect x="24" y={topo} width="32" height="6" rx="3" />
      <path d={`M29 ${topo + 6} Q31 ${base - 14} 21 ${base} H59 Q49 ${base - 14} 51 ${topo + 6} Z`} />
      <rect x="17" y={base} width="46" height="8" rx="3" />
      <rect x="13" y={base + 8} width="54" height="6" rx="3" />
    </g>
  );
}

function Rei({ fill }: { fill: string }) {
  return (
    <g>
      <g fill={fill} {...TRACO}>
        <rect x="37" y="2" width="6" height="22" rx="1.5" />
        <rect x="29" y="9" width="22" height="6" rx="1.5" />
        <path d="M40 24 C27 24 22 36 27 45 L53 45 C58 36 53 24 40 24 Z" />
      </g>
      <Corpo fill={fill} topo={45} base={92} />
    </g>
  );
}

function Rainha({ fill }: { fill: string }) {
  return (
    <g>
      <g fill={fill} {...TRACO}>
        {[22, 31, 40, 49, 58].map((x, i) => (
          <circle key={x} cx={x} cy={i === 2 ? 7 : i % 2 === 0 ? 15 : 10} r="4.2" />
        ))}
        <path d="M19 20 L26 46 H54 L61 20 L51 31 L40 17 L29 31 Z" />
      </g>
      <Corpo fill={fill} topo={46} base={92} />
    </g>
  );
}

function Peao({ fill }: { fill: string }) {
  return (
    <g>
      <g fill={fill} {...TRACO}>
        <circle cx="40" cy="26" r="14" />
      </g>
      <Corpo fill={fill} topo={42} base={80} />
    </g>
  );
}

/** Rei e rainha juntos: "Adulto". */
export function PecasAdulto({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 140 114" className={className} aria-hidden="true" focusable="false">
      <Defs id={id} />
      <g transform="translate(-4 0)">
        <Rei fill={`url(#${id})`} />
      </g>
      <g transform="translate(52 6) scale(0.95)">
        <Rainha fill={`url(#${id})`} />
      </g>
    </svg>
  );
}

/** Peão: "Kids". */
export function PecaKids({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 80 100" className={className} aria-hidden="true" focusable="false">
      <Defs id={id} />
      <Peao fill={`url(#${id})`} />
    </svg>
  );
}
