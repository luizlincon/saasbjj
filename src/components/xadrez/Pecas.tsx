import { useId, type ReactNode } from "react";

/**
 * Silhuetas de peças de xadrez (SVG inline, sem dependência). Decorativas (aria-hidden); usam `currentColor`, então pegam a
 * cor do texto ao redor. `PecasAdulto`/`PecaKids` (rei+rainha e peão em branco com sombreado) ficam em
 * `components/matricula/PecasXadrez`.
 */

function Svg({ className, children, caixa = "0 0 64 64"}: { className?: string | undefined; children: ReactNode; caixa?: string }) {
  return (
    <svg viewBox={caixa} className={className} fill="currentColor" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export function PecaCavalo({ className }: { className?: string }) {
  const id = useId();
  return (
    <Svg {...(className ? { className } : {})}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.72" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id})`}
        d="M20 54h30c1-9-1-16-6-21 6-4 9-11 6-18-3-6-10-9-17-8l-3-5-4 7c-8 4-14 11-15 20l7 4c4-2 6-5 9-7-3 6-8 11-7 28Z"
      />
      <circle cx="39" cy="19" r="2" fill="var(--color-background, #0d0d0f)" />
      <rect x="15" y="54" width="40" height="6" rx="2.5" />
    </Svg>
  );
}

export function PecaTorre({ className }: { className?: string }) {
  return (
    <Svg {...(className ? { className } : {})}>
      <path d="M17 6h7v6h5V6h6v6h5V6h7v14l-5 5v19l6 6v4H16v-4l6-6V25l-5-5V6Z" />
      <rect x="13" y="54" width="38" height="6" rx="2.5" />
    </Svg>
  );
}

export function PecaRei({ className }: { className?: string }) {
  return (
    <Svg {...(className ? { className } : {})}>
      <path d="M29 3h6v5h5v6h-5v4c9 3 14 10 12 18-1 5-4 7-6 9l5 9H18l5-9c-2-2-5-4-6-9-2-8 3-15 12-18v-4h-5V8h5V3Z" />
      <rect x="13" y="54" width="38" height="6" rx="2.5" />
    </Svg>
  );
}

export function PecaPeao({ className }: { className?: string }) {
  return (
    <Svg {...(className ? { className } : {})}>
      <circle cx="32" cy="16" r="9" />
      <path d="M23 28h18v5h-4c1 7 5 12 9 21H18c4-9 8-14 9-21h-4v-5Z" />
      <rect x="13" y="54" width="38" height="6" rx="2.5" />
    </Svg>
  );
}
