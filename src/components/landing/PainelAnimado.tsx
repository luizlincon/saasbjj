import { useEffect, useState } from "react";
import { StatusPill } from "@/components/StatusPill";
import { cn } from "@/lib/utils";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

type Linha = { nome: string; apoio: string; valor: number; pago: boolean };
const INICIAL: Linha[] = [
  { nome: "Marina Souza", apoio: "Pix · vence dia 10", valor: 150, pago: true },
  { nome: "Carlos Lima", apoio: "Boleto · vence dia 12", valor: 180, pago: false },
  { nome: "Paula Reis", apoio: "Pix · venceu dia 5", valor: 150, pago: false },
  { nome: "Bruno Alves", apoio: "Cartão · recorrente", valor: 220, pago: false },
];
const CHEGADAS = ["Marina Souza", "Carlos Lima", "Bruno Alves", "Paula Reis"];

/**
 * Painel do herói que "trabalha sozinho": as mensalidades vão sendo baixadas, a receita sobe e a presença chega pela porta.
 * É só exemplo (rótulo na tela). Movimento reduzido: fica parado, já com tudo pago.
 */
export function PainelAnimado() {
  const [linhas, setLinhas] = useState<Linha[]>(INICIAL);
  const [destaque, setDestaque] = useState<string | null>(null);
  const [chegada, setChegada] = useState<string | null>(null);
  const [receita, setReceita] = useState(18450);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLinhas(INICIAL.map((l) => ({ ...l, pago: true })));
      return;
    }
    let passo = 0;
    const timers: number[] = [];
    const ciclo = () => {
      const pendentes = INICIAL.filter((l) => !l.pago);
      const alvo = pendentes[passo % pendentes.length]!;
      setLinhas((ls) => ls.map((l) => (l.nome === alvo.nome ? { ...l, pago: true } : l)));
      setDestaque(alvo.nome);
      setReceita((r) => r + alvo.valor);
      timers.push(window.setTimeout(() => setDestaque(null), 1400));
      setChegada(CHEGADAS[passo % CHEGADAS.length]!);
      timers.push(window.setTimeout(() => setChegada(null), 2600));
      passo += 1;
      if (passo % pendentes.length === 0) {
        timers.push(window.setTimeout(() => { setLinhas(INICIAL); setReceita(18450); }, 2800));
      }
    };
    const primeiro = window.setTimeout(ciclo, 1800);
    const intervalo = window.setInterval(ciclo, 3600);
    return () => {
      window.clearTimeout(primeiro);
      window.clearInterval(intervalo);
      timers.forEach(window.clearTimeout);
    };
  }, []);

  const emAtraso = linhas.filter((l) => !l.pago && l.apoio.includes("venceu")).length;
  const pagos = linhas.filter((l) => l.pago).length;

  return (
    <div className="relative" data-ui>
      <div className="overflow-hidden rounded-xl bg-background shadow-[0_30px_80px_-30px_rgba(0,0,0,0.35)]">
        <div className="flex items-center gap-2 bg-sidebar px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#FF7A1A]" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/30" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/30" />
          <span className="ml-3 text-xs font-semibold text-white/80">FlowFight · Painel</span>
        </div>
        <div className="p-4 sm:p-5">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg bg-surface p-3">
              <p className="text-[11px] text-muted-foreground">Receita do mês</p>
              <p className="tabular-nums mt-1 text-lg font-extrabold sm:text-xl">{brl(receita)}</p>
            </div>
            <div className="rounded-lg bg-surface p-3">
              <p className="text-[11px] text-muted-foreground">Pagas</p>
              <p className="tabular-nums mt-1 text-lg font-extrabold sm:text-xl">{pagos} de {linhas.length}</p>
            </div>
            <div className="rounded-lg bg-surface p-3">
              <p className="text-[11px] text-muted-foreground">Em atraso</p>
              <p className="tabular-nums mt-1 text-lg font-extrabold sm:text-xl">{emAtraso}</p>
            </div>
          </div>
          <p className="mb-2 mt-5 text-sm font-bold">Mensalidades</p>
          <ul className="space-y-2">
            {linhas.map((l) => (
              <li key={l.nome} className={cn("flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 transition-colors duration-700", destaque === l.nome ? "bg-success/15" : "bg-surface")}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{l.nome}</p>
                  <p className="truncate text-xs text-muted-foreground">{l.apoio}</p>
                </div>
                <StatusPill tone={l.pago ? "success" : l.apoio.includes("venceu") ? "warning" : "gold"}>{l.pago ? "Pago" : l.apoio.includes("venceu") ? "Em atraso" : "A vencer"}</StatusPill>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-right text-[11px] text-muted-foreground">Dados de exemplo</p>
        </div>
      </div>
      <div
        aria-hidden
        className={cn(
          "absolute -bottom-5 left-3 right-3 flex items-center gap-3 rounded-xl bg-foreground px-4 py-3 text-sm text-background shadow-xl transition-all duration-500 sm:left-auto sm:right-[-12px] sm:w-72",
          chegada ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
        )}
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-success" />
        <span className="min-w-0 truncate">
          Presença registrada: <strong>{chegada ?? "—"}</strong>
        </span>
      </div>
    </div>
  );
}
