import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Sinal } from "@/lib/ceo";

/**
 * Peças visuais do painel do CEO. SVG e CSS puros (sem biblioteca de gráfico): renderizam igual no servidor e no
 * navegador, herdam as cores do tema e não pesam. Cores do semáforo: verde = bom, laranja = atenção, vermelho = ruim.
 */

export const COR_DO_SINAL: Record<Sinal, string> = {
  bom: "var(--success)",
  atencao: "var(--warning)",
  ruim: "var(--destructive)",
  neutro: "var(--muted-foreground)",
};

const ROTULO_DO_SINAL: Record<Sinal, string> = {
  bom: "Saudável",
  atencao: "Atenção",
  ruim: "Crítico",
  neutro: "Sem dados",
};

export function SelinhoDoSinal({ sinal }: { sinal: Sinal }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
      <span className="size-2 rounded-full" style={{ background: COR_DO_SINAL[sinal] }} aria-hidden />
      {ROTULO_DO_SINAL[sinal]}
    </span>
  );
}

/** Cartão de indicador: título, número grande, semáforo, meta e, se quiser, um gráfico embaixo. */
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
  return (
    <section className={cn("flex min-w-0 flex-col rounded-xl border border-border bg-card p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</h3>
        <SelinhoDoSinal sinal={sinal} />
      </div>
      <p className="num mt-2 text-3xl font-semibold leading-none tracking-tight">{valor}</p>
      {meta && <p className="mt-1.5 text-xs text-muted-foreground">{meta}</p>}
      {children && <div className="mt-3 flex-1">{children}</div>}
      {apoio && <p className="mt-3 border-t border-border pt-2 text-[11px] leading-snug text-muted-foreground">{apoio}</p>}
    </section>
  );
}

/** Velocímetro em meia-lua. `valor` e `max` na mesma unidade; o centro mostra `texto`. */
export function Velocimetro({ valor, max, sinal, texto, rotulo }: { valor: number | null; max: number; sinal: Sinal; texto: string; rotulo?: string }) {
  const frac = valor === null ? 0 : Math.max(0, Math.min(1, valor / max));
  const raio = 52;
  const arco = Math.PI * raio;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 140 84" className="w-full max-w-[220px]" role="img" aria-label={rotulo ?? texto}>
        <path d="M 18 74 A 52 52 0 0 1 122 74" fill="none" strokeWidth="12" strokeLinecap="round" style={{ stroke: "var(--muted)" }} />
        <path
          d="M 18 74 A 52 52 0 0 1 122 74"
          fill="none"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${arco * frac} ${arco}`}
          style={{ stroke: COR_DO_SINAL[sinal], transition: "stroke-dasharray .6s ease" }}
        />
        <text x="70" y="68" textAnchor="middle" className="num fill-foreground text-[22px] font-semibold">
          {texto}
        </text>
      </svg>
      {rotulo && <p className="-mt-1 text-center text-[11px] text-muted-foreground">{rotulo}</p>}
    </div>
  );
}

/** Barras verticais por mês, com valor em cima e rótulo embaixo. */
export function BarrasMensais({
  pontos,
  formatar = (n) => String(n),
  cor = "var(--primary)",
  destacarUltimo = true,
}: {
  pontos: { rotulo: string; valor: number }[];
  formatar?: (n: number) => string;
  cor?: string;
  destacarUltimo?: boolean;
}) {
  const max = Math.max(1, ...pontos.map((p) => p.valor));
  return (
    <div className="flex h-36 items-end gap-2" role="img" aria-label={pontos.map((p) => `${p.rotulo}: ${formatar(p.valor)}`).join("; ")}>
      {pontos.map((p, i) => {
        const ultimo = i === pontos.length - 1;
        return (
          <div key={p.rotulo} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className="num text-[10px] text-muted-foreground">{formatar(p.valor)}</span>
            <div
              className="w-full rounded-t-md"
              style={{ height: `${Math.max(3, (p.valor / max) * 100)}%`, background: cor, opacity: destacarUltimo && !ultimo ? 0.45 : 1, transition: "height .5s ease" }}
            />
            <span className="text-[10px] text-muted-foreground">{p.rotulo}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Duas séries lado a lado por mês (entradas × saídas). */
export function BarrasDuplas({
  pontos,
  nomeA,
  nomeB,
}: {
  pontos: { rotulo: string; a: number; b: number }[];
  nomeA: string;
  nomeB: string;
}) {
  const max = Math.max(1, ...pontos.flatMap((p) => [p.a, p.b]));
  return (
    <div>
      <div className="flex h-32 items-end gap-3">
        {pontos.map((p) => (
          <div key={p.rotulo} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <div className="flex h-full w-full items-end justify-center gap-1">
              <div className="flex h-full w-1/2 flex-col items-center justify-end gap-0.5">
                <span className="num text-[10px] text-muted-foreground">{p.a}</span>
                <div className="w-full rounded-t-sm" style={{ height: `${Math.max(3, (p.a / max) * 100)}%`, background: "var(--success)" }} />
              </div>
              <div className="flex h-full w-1/2 flex-col items-center justify-end gap-0.5">
                <span className="num text-[10px] text-muted-foreground">{p.b}</span>
                <div className="w-full rounded-t-sm" style={{ height: `${Math.max(3, (p.b / max) * 100)}%`, background: "var(--destructive)" }} />
              </div>
            </div>
            <span className="text-[10px] text-muted-foreground">{p.rotulo}</span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-4 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: "var(--success)" }} />{nomeA}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: "var(--destructive)" }} />{nomeB}</span>
      </div>
    </div>
  );
}

/** Linha de tendência com área. Valores nulos viram buracos. */
export function Linha({ pontos, formatar = (n) => String(n), meta }: { pontos: { rotulo: string; valor: number | null }[]; formatar?: (n: number) => string; meta?: number }) {
  const validos = pontos.filter((p): p is { rotulo: string; valor: number } => p.valor !== null);
  if (validos.length < 2) return <p className="py-6 text-center text-xs text-muted-foreground">Ainda não há meses suficientes para traçar a tendência.</p>;
  const max = Math.max(1, meta ?? 0, ...validos.map((p) => p.valor));
  const largura = 300;
  const altura = 90;
  const x = (i: number) => 12 + (i * (largura - 24)) / Math.max(1, pontos.length - 1);
  const y = (v: number) => altura - 8 - (v / max) * (altura - 24);
  const segmentos = pontos.map((p, i) => (p.valor === null ? null : `${x(i)},${y(p.valor)}`)).filter(Boolean) as string[];
  return (
    <svg viewBox={`0 0 ${largura} ${altura + 14}`} className="w-full" role="img" aria-label={pontos.map((p) => `${p.rotulo}: ${p.valor === null ? "sem dado" : formatar(p.valor)}`).join("; ")}>
      {meta !== undefined && (
        <g>
          <line x1="0" x2={largura} y1={y(meta)} y2={y(meta)} strokeDasharray="4 4" strokeWidth="1" style={{ stroke: "var(--muted-foreground)" }} />
          <text x={largura - 2} y={y(meta) - 3} textAnchor="end" className="fill-muted-foreground text-[8px]">meta {formatar(meta)}</text>
        </g>
      )}
      <polyline points={segmentos.join(" ")} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" style={{ stroke: "var(--primary)" }} />
      {pontos.map((p, i) =>
        p.valor === null ? null : (
          <g key={p.rotulo}>
            <circle cx={x(i)} cy={y(p.valor)} r="3.5" style={{ fill: "var(--primary)" }} />
            <text x={x(i)} y={y(p.valor) - 7} textAnchor="middle" className="num fill-foreground text-[9px]">{formatar(p.valor)}</text>
          </g>
        ),
      )}
      {pontos.map((p, i) => (
        <text key={`r-${p.rotulo}`} x={x(i)} y={altura + 10} textAnchor="middle" className="fill-muted-foreground text-[9px]">{p.rotulo}</text>
      ))}
    </svg>
  );
}

const PALETA = ["var(--primary)", "var(--success)", "var(--warning)", "var(--accent)", "var(--destructive)", "var(--muted-foreground)"];

/** Rosca com legenda. */
export function Rosca({ fatias, centro }: { fatias: { rotulo: string; valor: number }[]; centro?: ReactNode }) {
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  if (!total) return <p className="py-6 text-center text-xs text-muted-foreground">Sem dados.</p>;
  const raio = 38;
  const circ = 2 * Math.PI * raio;
  let acumulado = 0;
  return (
    <div className="flex items-center gap-4">
      <div className="relative size-28 shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={fatias.map((f) => `${f.rotulo}: ${f.valor}`).join("; ")}>
          <circle cx="50" cy="50" r={raio} fill="none" strokeWidth="14" style={{ stroke: "var(--muted)" }} />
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
                strokeWidth="14"
                strokeDasharray={`${Math.max(0, parte - 1)} ${circ}`}
                strokeDashoffset={-desloque}
                style={{ stroke: PALETA[i % PALETA.length] }}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-center">{centro}</div>
      </div>
      <ul className="min-w-0 flex-1 space-y-1 text-xs">
        {fatias.map((f, i) => (
          <li key={f.rotulo} className="flex items-center gap-2">
            <span className="size-2 shrink-0 rounded-sm" style={{ background: PALETA[i % PALETA.length] }} />
            <span className="min-w-0 flex-1 truncate capitalize">{f.rotulo}</span>
            <span className="num text-muted-foreground">{f.valor} · {Math.round((f.valor / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barras horizontais com rótulo e valor; `sinalDe` pinta cada barra pelo semáforo. */
export function BarrasHorizontais({
  linhas,
  max,
  sufixo = "",
}: {
  linhas: { rotulo: string; valor: number; texto?: string; sinal?: Sinal; apoio?: string }[];
  max?: number;
  sufixo?: string;
}) {
  const teto = max ?? Math.max(1, ...linhas.map((l) => l.valor));
  return (
    <ul className="space-y-2">
      {linhas.map((l) => (
        <li key={l.rotulo}>
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="min-w-0 truncate">
              {l.rotulo}
              {l.apoio && <span className="ml-1.5 text-muted-foreground">{l.apoio}</span>}
            </span>
            <span className="num shrink-0 text-muted-foreground">{l.texto ?? `${l.valor}${sufixo}`}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, (l.valor / teto) * 100))}%`, background: COR_DO_SINAL[l.sinal ?? "neutro"] === COR_DO_SINAL.neutro ? "var(--primary)" : COR_DO_SINAL[l.sinal ?? "neutro"], transition: "width .5s ease" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Funil de captação: cada etapa mostra o tamanho e a taxa sobre a etapa anterior. */
export function Funil({ etapas }: { etapas: { rotulo: string; valor: number }[] }) {
  const topo = Math.max(1, etapas[0]?.valor ?? 1);
  return (
    <ul className="space-y-2">
      {etapas.map((e, i) => {
        const anterior = i === 0 ? null : (etapas[i - 1]?.valor ?? 0);
        const taxa = anterior ? Math.round((e.valor / anterior) * 100) : null;
        return (
          <li key={e.rotulo} className="flex items-center gap-3">
            <div className="h-8 rounded-md" style={{ width: `${Math.max(8, (e.valor / topo) * 100)}%`, background: "var(--primary)", opacity: 1 - i * 0.2 }} />
            <span className="num text-sm font-semibold">{e.valor}</span>
            <span className="text-xs text-muted-foreground">{e.rotulo}{taxa !== null && ` · ${taxa}%`}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Sete colunas (dom a sáb) pintadas pela intensidade da presença média. */
export function MapaDaSemana({ valores }: { valores: number[] }) {
  const nomes = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const max = Math.max(0.1, ...valores);
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {valores.map((v, i) => (
        <div key={nomes[i]} className="text-center">
          <div
            className="flex h-14 items-center justify-center rounded-md text-sm font-semibold"
            style={{ background: "var(--primary)", opacity: Math.max(0.08, v / max), color: v / max > 0.5 ? "var(--primary-foreground)" : "var(--foreground)" }}
          >
            <span className="num">{v}</span>
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground">{nomes[i]}</p>
        </div>
      ))}
    </div>
  );
}
