import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** Quanto a mensalidade em atraso custa por mês e por ano. Só aritmética com os números que o dono informa. */
export function perdaDaInadimplencia(alunos: number, mensalidade: number, percentualEmAtraso: number): { mes: number; ano: number } {
  const mes = Math.round(alunos * mensalidade * (percentualEmAtraso / 100));
  return { mes, ano: mes * 12 };
}

function Controle({ id, rotulo, valor, min, max, passo, formato, aoMudar }: { id: string; rotulo: string; valor: number; min: number; max: number; passo: number; formato: (v: number) => string; aoMudar: (v: number) => void }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-fluid-base font-semibold">{rotulo}</label>
        <output htmlFor={id} className="tabular-nums font-display text-fluid-xl font-extrabold">{formato(valor)}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={passo}
        value={valor}
        onChange={(e) => aoMudar(Number(e.target.value))}
        className="mt-3 h-8 w-full cursor-pointer accent-primary"
      />
    </div>
  );
}

export function Calculadora() {
  const [alunos, setAlunos] = useState(120);
  const [mensalidade, setMensalidade] = useState(150);
  const [atraso, setAtraso] = useState(12);
  const { mes, ano } = perdaDaInadimplencia(alunos, mensalidade, atraso);

  return (
    <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
      <div className="space-y-9">
        <Controle id="calc-alunos" rotulo="Alunos ativos" valor={alunos} min={20} max={600} passo={10} formato={(v) => String(v)} aoMudar={setAlunos} />
        <Controle id="calc-mensalidade" rotulo="Mensalidade média" valor={mensalidade} min={60} max={500} passo={10} formato={brl} aoMudar={setMensalidade} />
        <Controle id="calc-atraso" rotulo="Alunos em atraso no mês" valor={atraso} min={1} max={40} passo={1} formato={(v) => `${v}%`} aoMudar={setAtraso} />
      </div>
      <div className="flex flex-col justify-between rounded-2xl bg-foreground p-8 text-background sm:p-10" aria-live="polite">
        <div>
          <p className="text-fluid-base text-background/75">Dinheiro parado em atraso, todo mês</p>
          <p className="tabular-nums mt-2 font-display text-[clamp(2.5rem,7vw,4rem)] font-extrabold leading-none tracking-tight">{brl(mes)}</p>
          <p className="tabular-nums mt-4 text-fluid-lg text-background/85">
            Em um ano: <strong className="text-primary">{brl(ano)}</strong>
          </p>
        </div>
        <div className="mt-8">
          <p className="text-fluid-sm leading-relaxed text-background/75">
            Cobrança automática no vencimento e lembrete por WhatsApp e e-mail existem para esse número cair. Conta feita com os valores que você escolheu.
          </p>
          <Button asChild size="lg" className="mt-6 h-14 w-full px-8 text-base font-bold sm:w-auto">
            <Link to="/criar-academia">Testar grátis por 14 dias</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
