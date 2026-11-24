import { useEffect, useId, useState, type MouseEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Sinal } from "@/lib/ceo";

/**
 * Peças visuais do painel do CEO. SVG e CSS puros (sem biblioteca de gráfico): renderizam igual no servidor e no
 * navegador, herdam as cores do tema e não pesam. Cores do semáforo: verde = bom, laranja = atenção, vermelho = ruim.
 * As animações (contagem, varredura, crescimento das barras) começam depois que o componente monta e são desligadas
 * quando a pessoa pede menos movimento (`prefers-reduced-motion`); os estilos de cartão vivem em `styles-ceo.css`.
 */

export const COR_DO_SINAL: Record<Sinal, string> = {
  bom: "var(--success)",
  atencao: "var(--warning)",
  ruim: "var(--destructive)",
  neutro: "var(--ceo-ouro, var(--muted-foreground))",
};

const ROTULO_DO_SINAL: Record<Sinal, string> = {
  bom: "Saudável",
  atencao: "Atenção",
  ruim: "Crítico",
  neutro: "Sem dados",
};

const claro = (cor: string, pct = 38) => `color-mix(in oklch, ${cor}, white ${pct}%)`;

function reduzMovimento(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** `false` no primeiro desenho e `true` logo depois: é o gatilho das transições de entrada. */
export function useMontado(atrasoMs = 80): boolean {
  const [montado, setMontado] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMontado(true), atrasoMs);
    return () => clearTimeout(t);
  }, [atrasoMs]);
  return montado;
}

/** Número que sobe de zero até o valor (ease-out). Termina exatamente no valor. */
export function Contador({ valor, formatar = (n) => String(Math.round(n)), duracao = 1200 }: { valor: number; formatar?: (n: number) => string; duracao?: number }) {
  const [atual, setAtual] = useState(reduzMovimento() ? valor : 0);
  useEffect(() => {
    if (reduzMovimento()) {
      setAtual(valor);
      return;
    }
    let quadro = 0;
    const inicio = performance.now();
    const passo = (agora: number) => {
      const p = Math.min(1, (agora - inicio) / duracao);
      setAtual(valor * (1 - Math.pow(1 - p, 4)));
      if (p < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [valor, duracao]);
  return <span className="tabular-nums">{formatar(atual)}</span>;
}

export function SelinhoDoSinal({ sinal }: { sinal: Sinal }) {
  const cor = COR_DO_SINAL[sinal];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]"
      style={{ color: cor, borderColor: `color-mix(in oklch, ${cor} 40%, transparent)`, background: `color-mix(in oklch, ${cor} 10%, transparent)` }}
    >
      <span className={sinal === "bom" || sinal === "ruim" ? "ceo-vivo" : "inline-block size-2 rounded-full"} style={{ ["--cor" as string]: cor, background: cor, width: 6, height: 6 }} aria-hidden />
      {ROTULO_DO_SINAL[sinal]}
    </span>
  );
}

/** Cartão de indicador: vidro escuro, filete do semáforo, brilho que segue o mouse, número grande e gráfico opcional. */
export function CartaoKpi({
  titulo,
  valor,
  sinal = "neutro",
  meta,
  apoio,
  className,
  children,
}: {
  titulo: string;
  valor: ReactNode;
  sinal?: Sinal;
  meta?: string;
  apoio?: string;
  className?: string;
  children?: ReactNode;
}) {
  const aoMover = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <section className={cn("ceo-card flex min-w-0 flex-col p-5", className)} style={{ ["--sinal" as string]: COR_DO_SINAL[sinal] }} onMouseMove={aoMover}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{titulo}</h3>
        {sinal !== "neutro" && <SelinhoDoSinal sinal={sinal} />}
      </div>
      <p className="mt-3 text-[2.4rem] leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
        {valor}
      </p>
      {meta && <p className="mt-2 text-xs leading-snug text-muted-foreground">{meta}</p>}
      {children && <div className="mt-4 flex-1">{children}</div>}
      {apoio && <p className="mt-4 border-t border-white/10 pt-3 text-[11px] leading-snug text-muted-foreground">{apoio}</p>}
    </section>
  );
}

/** Velocímetro em meia-lua com gradiente, escala e ponteiro. O arco varre de zero até o valor ao entrar. */
export function Velocimetro({ valor, max, sinal, texto, rotulo }: { valor: number | null; max: number; sinal: Sinal; texto: string; rotulo?: string }) {
  const id = useId().replace(/:/g, "");
  const montado = useMontado(250);
  const frac = valor === null ? 0 : Math.max(0, Math.min(1, valor / max));
  const raio = 54;
  const arco = Math.PI * raio;
  const cor = COR_DO_SINAL[sinal];
  const ang = Math.PI * (1 - (montado ? frac : 0));
  const px = 70 + raio * Math.cos(ang);
  const py = 76 - raio * Math.sin(ang);
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 140 92" className="w-full max-w-[230px] overflow-visible" role="img" aria-label={rotulo ?? texto}>
        <defs>
          <linearGradient id={`g${id}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" style={{ stopColor: claro(cor, 8) }} />
            <stop offset="100%" style={{ stopColor: claro(cor, 45) }} />
          </linearGradient>
        </defs>
        {Array.from({ length: 11 }, (_, i) => {
          const a = Math.PI * (1 - i / 10);
          const r1 = raio + 9;
          const r2 = raio + (i % 5 === 0 ? 14 : 11);
          return <line key={i} x1={70 + r1 * Math.cos(a)} y1={76 - r1 * Math.sin(a)} x2={70 + r2 * Math.cos(a)} y2={76 - r2 * Math.sin(a)} strokeWidth="1" strokeLinecap="round" style={{ stroke: "oklch(1 0 0 / 0.22)" }} />;
        })}
        <path d="M 16 76 A 54 54 0 0 1 124 76" fill="none" strokeWidth="9" strokeLinecap="round" style={{ stroke: "oklch(1 0 0 / 0.08)" }} />
        <path
          d="M 16 76 A 54 54 0 0 1 124 76"
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          stroke={`url(#g${id})`}
          strokeDasharray={`${montado ? arco * frac : 0} ${arco}`}
          style={{ transition: "stroke-dasharray 1.4s cubic-bezier(.2,.8,.2,1)", filter: `drop-shadow(0 0 7px color-mix(in oklch, ${cor} 70%, transparent))` }}
        />
        {valor !== null && <circle cx={px} cy={py} r="4.5" style={{ fill: "white", filter: `drop-shadow(0 0 6px ${cor})`, transition: "all 1.4s cubic-bezier(.2,.8,.2,1)" }} />}
        <text x="70" y="70" textAnchor="middle" className="fill-foreground text-[24px]" style={{ fontFamily: "var(--font-display)" }}>
          {texto}
        </text>
      </svg>
      {rotulo && <p className="-mt-1 text-center text-[11px] text-muted-foreground">{rotulo}</p>}
    </div>
  );
}

/** Anel de progresso com percentual no centro. */
export function AnelProgresso({ percentual, sinal, rotulo }: { percentual: number | null; sinal: Sinal; rotulo?: string }) {
  const id = useId().replace(/:/g, "");
  const montado = useMontado(250);
  const raio = 44;
  const circ = 2 * Math.PI * raio;
  const frac = percentual === null ? 0 : Math.max(0, Math.min(1, percentual / 100));
  const cor = COR_DO_SINAL[sinal];
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 110 110" className="size-28 shrink-0 -rotate-90" role="img" aria-label={rotulo ?? "progresso"}>
        <defs>
          <linearGradient id={`a${id}`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" style={{ stopColor: claro(cor, 5) }} />
            <stop offset="100%" style={{ stopColor: claro(cor, 50) }} />
          </linearGradient>
        </defs>
        <circle cx="55" cy="55" r={raio} fill="none" strokeWidth="9" style={{ stroke: "oklch(1 0 0 / 0.08)" }} />
        <circle
          cx="55"
          cy="55"
          r={raio}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          stroke={`url(#a${id})`}
          strokeDasharray={`${montado ? circ * frac : 0} ${circ}`}
          style={{ transition: "stroke-dasharray 1.4s cubic-bezier(.2,.8,.2,1)", filter: `drop-shadow(0 0 6px color-mix(in oklch, ${cor} 65%, transparent))` }}
        />
      </svg>
      <div>
        <p className="text-4xl leading-none" style={{ fontFamily: "var(--font-display)" }}>
          {percentual === null ? "—" : <Contador valor={percentual} formatar={(n) => `${Math.round(n)}%`} />}
        </p>
        {rotulo && <p className="mt-1.5 text-xs text-muted-foreground">{rotulo}</p>}
      </div>
    </div>
  );
}

/** Linha pequena com área, sem rótulos: tendência de relance. */
export function Sparkline({ valores, className }: { valores: number[]; className?: string }) {
  const id = useId().replace(/:/g, "");
  const montado = useMontado(300);
  if (valores.length < 2) return null;
  const max = Math.max(1, ...valores);
  const l = 200;
  const a = 56;
  const pts = valores.map((v, i) => [(i * l) / (valores.length - 1), a - 4 - (v / max) * (a - 12)] as const);
  const linha = pts.map(([x, y], i) => (i === 0 ? `M ${x},${y}` : `L ${x},${y}`)).join(" ");
  return (
    <svg viewBox={`0 0 ${l} ${a}`} className={cn("w-full", className)} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={`s${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" style={{ stopColor: "var(--ceo-ouro)", stopOpacity: 0.35 }} />
          <stop offset="100%" style={{ stopColor: "var(--ceo-ouro)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path d={`${linha} L ${l},${a} L 0,${a} Z`} fill={`url(#s${id})`} style={{ opacity: montado ? 1 : 0, transition: "opacity 1s ease .5s" }} />
      <path d={linha} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={montado ? 0 : 1} vectorEffect="non-scaling-stroke" style={{ stroke: "var(--ceo-ouro)", transition: "stroke-dashoffset 1.6s cubic-bezier(.2,.8,.2,1)" }} />
    </svg>
  );
}

/** Barras verticais por mês: crescem de baixo para cima em cascata. */
export function BarrasMensais({
  pontos,
  formatar = (n) => String(n),
  cor = "var(--ceo-ouro)",
  destacarUltimo = true,
}: {
  pontos: { rotulo: string; valor: number }[];
  formatar?: (n: number) => string;
  cor?: string;
  destacarUltimo?: boolean;
}) {
  const montado = useMontado();
  const max = Math.max(1, ...pontos.map((p) => p.valor));
  return (
    <div className="flex h-40 items-end gap-2.5" role="img" aria-label={pontos.map((p) => `${p.rotulo}: ${formatar(p.valor)}`).join("; ")}>
      {pontos.map((p, i) => {
        const ultimo = i === pontos.length - 1;
        return (
          <div key={p.rotulo} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
            <span className="num text-[10px] text-muted-foreground" style={{ opacity: montado ? 1 : 0, transition: `opacity .6s ease ${300 + i * 80}ms` }}>
              {formatar(p.valor)}
            </span>
            <div
              className="w-full rounded-t-lg"
              style={{
                height: montado ? `${Math.max(3, (p.valor / max) * 100)}%` : "0%",
                background: `linear-gradient(to top, color-mix(in oklch, ${cor} 25%, transparent), ${claro(cor, ultimo ? 30 : 0)})`,
                opacity: destacarUltimo && !ultimo ? 0.55 : 1,
                boxShadow: ultimo ? `0 0 22px -4px color-mix(in oklch, ${cor} 60%, transparent)` : undefined,
                transition: `height 1s cubic-bezier(.2,.8,.2,1) ${i * 80}ms`,
              }}
            />
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{p.rotulo}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Duas séries lado a lado por mês (entradas × saídas). */
export function BarrasDuplas({ pontos, nomeA, nomeB }: { pontos: { rotulo: string; a: number; b: number }[]; nomeA: string; nomeB: string }) {
  const montado = useMontado();
  const max = Math.max(1, ...pontos.flatMap((p) => [p.a, p.b]));
  const coluna = (valor: number, cor: string, i: number) => (
    <div className="flex h-full w-1/2 flex-col items-center justify-end gap-0.5">
      <span className="num text-[10px] text-muted-foreground" style={{ opacity: montado ? 1 : 0, transition: `opacity .6s ease ${300 + i * 80}ms` }}>
        {valor}
      </span>
      <div
        className="w-full rounded-t-md"
        style={{ height: montado ? `${Math.max(3, (valor / max) * 100)}%` : "0%", background: `linear-gradient(to top, color-mix(in oklch, ${cor} 20%, transparent), ${cor})`, transition: `height 1s cubic-bezier(.2,.8,.2,1) ${i * 80}ms` }}
      />
    </div>
  );
  return (
    <div>
      <div className="flex h-36 items-end gap-3">
        {pontos.map((p, i) => (
          <div key={p.rotulo} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
            <div className="flex h-full w-full items-end justify-center gap-1">
              {coluna(p.a, "var(--success)", i)}
              {coluna(p.b, "var(--destructive)", i)}
            </div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{p.rotulo}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: "var(--success)" }} />{nomeA}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: "var(--destructive)" }} />{nomeB}</span>
      </div>
    </div>
  );
}

/** Linha de tendência suave com área e desenho progressivo. Valores nulos viram buracos. */
export function Linha({ pontos, formatar = (n) => String(n), meta }: { pontos: { rotulo: string; valor: number | null }[]; formatar?: (n: number) => string; meta?: number }) {
  const id = useId().replace(/:/g, "");
  const montado = useMontado(200);
  const validos = pontos.filter((p): p is { rotulo: string; valor: number } => p.valor !== null);
  if (validos.length < 2) return <p className="py-6 text-center text-xs text-muted-foreground">Ainda não há meses suficientes para traçar a tendência.</p>;
  const max = Math.max(1, meta ?? 0, ...validos.map((p) => p.valor));
  const largura = 300;
  const altura = 96;
  const x = (i: number) => 14 + (i * (largura - 28)) / Math.max(1, pontos.length - 1);
  const y = (v: number) => altura - 8 - (v / max) * (altura - 28);
  const xy = pontos.flatMap((p, i) => (p.valor === null ? [] : [[x(i), y(p.valor)] as const]));
  // Curva suave: cada trecho usa o ponto médio em x como controle (sem passar do mínimo/máximo vizinho).
  const curva = xy.map(([px, py], i) => {
    if (i === 0) return `M ${px},${py}`;
    const [qx, qy] = xy[i - 1]!;
    const mx = (px + qx) / 2;
    return `C ${mx},${qy} ${mx},${py} ${px},${py}`;
  }).join(" ");
  const base = altura - 2;
  return (
    <svg viewBox={`0 0 ${largura} ${altura + 14}`} className="w-full" role="img" aria-label={pontos.map((p) => `${p.rotulo}: ${p.valor === null ? "sem dado" : formatar(p.valor)}`).join("; ")}>
      <defs>
        <linearGradient id={`l${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" style={{ stopColor: "var(--ceo-ouro)", stopOpacity: 0.32 }} />
          <stop offset="100%" style={{ stopColor: "var(--ceo-ouro)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      {meta !== undefined && (
        <g>
          <line x1="0" x2={largura} y1={y(meta)} y2={y(meta)} strokeDasharray="3 5" strokeWidth="1" style={{ stroke: "oklch(1 0 0 / 0.3)" }} />
          <text x={largura - 2} y={y(meta) - 4} textAnchor="end" className="fill-muted-foreground text-[8px] uppercase tracking-wider">meta {formatar(meta)}</text>
        </g>
      )}
      <path d={`${curva} L ${xy[xy.length - 1]![0]},${base} L ${xy[0]![0]},${base} Z`} fill={`url(#l${id})`} style={{ opacity: montado ? 1 : 0, transition: "opacity 1s ease .6s" }} />
      <path d={curva} fill="none" strokeWidth="2.5" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={montado ? 0 : 1} style={{ stroke: "var(--ceo-ouro)", filter: "drop-shadow(0 0 5px oklch(0.86 0.085 84 / .55))", transition: "stroke-dashoffset 1.6s cubic-bezier(.2,.8,.2,1)" }} />
      {pontos.map((p, i) =>
        p.valor === null ? null : (
          <g key={p.rotulo} style={{ opacity: montado ? 1 : 0, transition: `opacity .5s ease ${700 + i * 120}ms` }}>
            <circle cx={x(i)} cy={y(p.valor)} r="4" style={{ fill: "var(--background)", stroke: "var(--ceo-ouro)", strokeWidth: 2 }} />
            <text x={x(i)} y={y(p.valor) - 9} textAnchor="middle" className="num fill-foreground text-[9px]">{formatar(p.valor)}</text>
          </g>
        ),
      )}
      {pontos.map((p, i) => (
        <text key={`r-${p.rotulo}`} x={x(i)} y={altura + 11} textAnchor="middle" className="fill-muted-foreground text-[9px] uppercase tracking-wider">{p.rotulo}</text>
      ))}
    </svg>
  );
}

const PALETA = ["var(--ceo-ouro)", "var(--success)", "oklch(0.93 0.012 85)", "var(--warning)", "oklch(0.66 0.12 250)", "oklch(0.6 0.02 260)"];

/** Rosca com legenda; as fatias se desenham em sequência. */
export function Rosca({ fatias, centro }: { fatias: { rotulo: string; valor: number }[]; centro?: ReactNode }) {
  const montado = useMontado(200);
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  if (!total) return <p className="py-6 text-center text-xs text-muted-foreground">Sem dados.</p>;
  const raio = 38;
  const circ = 2 * Math.PI * raio;
  let acumulado = 0;
  return (
    <div className="flex items-center gap-5">
      <div className="relative size-32 shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={fatias.map((f) => `${f.rotulo}: ${f.valor}`).join("; ")}>
          <circle cx="50" cy="50" r={raio} fill="none" strokeWidth="11" style={{ stroke: "oklch(1 0 0 / 0.07)" }} />
          {fatias.map((f, i) => {
            const parte = (f.valor / total) * circ;
            const desloque = acumulado;
            acumulado += parte;
            return (
              <circle
                key={f.rotulo}
                cx="50"
                cy="50"
                r={raio}
                fill="none"
                strokeWidth="11"
                strokeDasharray={`${montado ? Math.max(0, parte - 1.5) : 0} ${circ}`}
                strokeDashoffset={-desloque}
                style={{ stroke: PALETA[i % PALETA.length], transition: `stroke-dasharray 1s cubic-bezier(.2,.8,.2,1) ${i * 130}ms` }}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-center text-2xl" style={{ fontFamily: "var(--font-display)" }}>
          {centro ?? <Contador valor={total} />}
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-1.5 text-xs">
        {fatias.map((f, i) => (
          <li key={f.rotulo} className="flex items-center gap-2">
            <span className="size-2 shrink-0 rounded-full" style={{ background: PALETA[i % PALETA.length] }} />
            <span className="min-w-0 flex-1 truncate capitalize">{f.rotulo}</span>
            <span className="num text-muted-foreground">{f.valor} · {Math.round((f.valor / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barras horizontais com rótulo e valor; `sinal` pinta cada barra pelo semáforo. Crescem em cascata. */
export function BarrasHorizontais({
  linhas,
  max,
  sufixo = "",
}: {
  linhas: { rotulo: string; valor: number; texto?: string; sinal?: Sinal; apoio?: string }[];
  max?: number;
  sufixo?: string;
}) {
  const montado = useMontado();
  const teto = max ?? Math.max(1, ...linhas.map((l) => l.valor));
  return (
    <ul className="space-y-3">
      {linhas.map((l, i) => {
        const cor = l.sinal && l.sinal !== "neutro" ? COR_DO_SINAL[l.sinal] : "var(--ceo-ouro)";
        return (
          <li key={l.rotulo}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="min-w-0 truncate">
                {l.rotulo}
                {l.apoio && <span className="ml-1.5 text-muted-foreground">{l.apoio}</span>}
              </span>
              <span className="num shrink-0 text-muted-foreground">{l.texto ?? `${l.valor}${sufixo}`}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full" style={{ background: "oklch(1 0 0 / 0.07)" }}>
              <div
                className="h-full rounded-full"
                style={{
                  width: montado ? `${Math.max(2, Math.min(100, (l.valor / teto) * 100))}%` : "0%",
                  background: `linear-gradient(90deg, color-mix(in oklch, ${cor} 55%, transparent), ${claro(cor, 25)})`,
                  boxShadow: `0 0 12px -2px color-mix(in oklch, ${cor} 60%, transparent)`,
                  transition: `width 1.1s cubic-bezier(.2,.8,.2,1) ${i * 90}ms`,
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Funil de captação: barras centralizadas que afinam a cada etapa, com a taxa sobre a etapa anterior. */
export function Funil({ etapas }: { etapas: { rotulo: string; valor: number }[] }) {
  const montado = useMontado();
  const topo = Math.max(1, etapas[0]?.valor ?? 1);
  return (
    <ul className="space-y-2.5">
      {etapas.map((e, i) => {
        const anterior = i === 0 ? null : (etapas[i - 1]?.valor ?? 0);
        const taxa = anterior ? Math.round((e.valor / anterior) * 100) : null;
        return (
          <li key={e.rotulo}>
            <div className="flex justify-center">
              <div
                className="flex h-9 items-center justify-center rounded-lg text-sm font-semibold text-black"
                style={{
                  width: montado ? `${Math.max(14, (e.valor / topo) * 100)}%` : "0%",
                  background: `linear-gradient(90deg, ${claro("var(--ceo-ouro)", 12 + i * 10)}, var(--ceo-ouro-2))`,
                  boxShadow: "0 8px 24px -12px oklch(0.84 0.085 82 / .6)",
                  transition: `width 1s cubic-bezier(.2,.8,.2,1) ${i * 140}ms`,
                }}
              >
                <span className="num">{e.valor}</span>
              </div>
            </div>
            <p className="mt-1 text-center text-[11px] text-muted-foreground">
              {e.rotulo}
              {taxa !== null && <span className="ml-1.5 text-foreground">· {taxa}%</span>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** Sete colunas (dom a sáb) pintadas pela intensidade da presença média. */
export function MapaDaSemana({ valores }: { valores: number[] }) {
  const montado = useMontado();
  const nomes = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const max = Math.max(0.1, ...valores);
  return (
    <div className="grid grid-cols-7 gap-2">
      {valores.map((v, i) => {
        const forca = v / max;
        return (
          <div key={nomes[i]} className="text-center">
            <div
              className="flex h-16 items-center justify-center rounded-xl text-sm font-semibold"
              style={{
                background: `linear-gradient(160deg, color-mix(in oklch, var(--ceo-ouro) ${Math.round(18 + forca * 72)}%, transparent), color-mix(in oklch, var(--ceo-ouro-2) ${Math.round(10 + forca * 60)}%, transparent))`,
                color: forca > 0.55 ? "oklch(0.15 0 0)" : "var(--foreground)",
                transform: montado ? "none" : "translateY(10px) scale(.92)",
                opacity: montado ? 1 : 0,
                boxShadow: forca > 0.85 ? "0 10px 26px -12px oklch(0.84 0.085 82 / .7)" : undefined,
                transition: `all .7s cubic-bezier(.2,.8,.2,1) ${i * 70}ms`,
              }}
            >
              <span className="num">{v}</span>
            </div>
            <p className="mt-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">{nomes[i]}</p>
          </div>
        );
      })}
    </div>
  );
}
