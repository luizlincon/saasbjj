import { useEffect, useState } from "react";
import { calcularTeto, conselhoDoTeto } from "@/lib/seu-teto";

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

function Barra({
  id,
  rotulo,
  valor,
  min,
  max,
  passo,
  formato,
  aoMudar,
}: {
  id: string;
  rotulo: string;
  valor: number;
  min: number;
  max: number;
  passo: number;
  formato: (v: number) => string;
  aoMudar: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-sm font-bold text-[#0E3A5D]">
          {rotulo}
        </label>
        <output
          htmlFor={id}
          className="tabular-nums font-display text-xl font-extrabold text-[#0E3A5D]"
        >
          {formato(valor)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={passo}
        value={valor}
        onChange={(e) => aoMudar(Number(e.target.value))}
        className="mt-2 h-8 w-full cursor-pointer accent-[#FF7A1A]"
      />
    </div>
  );
}

/**
 * Calculadora "Seu Teto" (landing e painel do dono): três barras, resultado em
 * dinheiro e o cérebro interpretando. `iniciais` pré-preenche com dados reais
 * da academia quando a tela do dono já os leu; na landing são exemplos.
 */
export function SeuTetoCalculadora({
  iniciais,
}: {
  iniciais?: { alunos?: number | undefined; mensalidade?: number | undefined } | undefined;
}) {
  const [m2, setM2] = useState(100);
  const [alunos, setAlunos] = useState(iniciais?.alunos ?? 60);
  const [mensalidade, setMensalidade] = useState(iniciais?.mensalidade ?? 150);
  const [tocou, setTocou] = useState(false);

  // Dados reais chegam depois da leitura: só pré-preenchem se o dono ainda não mexeu.
  useEffect(() => {
    if (tocou) return;
    if (iniciais?.alunos != null) setAlunos(iniciais.alunos);
    if (iniciais?.mensalidade != null) setMensalidade(iniciais.mensalidade);
  }, [iniciais?.alunos, iniciais?.mensalidade, tocou]);

  const mexer =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      setTocou(true);
      fn(v);
    };

  const r = calcularTeto(m2, alunos, mensalidade);
  const caixas = [
    { rotulo: "Por aula cabem", valor: String(r.porAula), apoio: "alunos com conforto" },
    { rotulo: "Teto de alunos ativos", valor: String(r.teto), apoio: "com sua grade de horários" },
    { rotulo: "Você fatura hoje", valor: brl(r.faturaHoje), apoio: "por mês" },
    { rotulo: "Faltam para lotar", valor: String(r.faltam), apoio: "alunos" },
  ];

  return (
    <div className="overflow-hidden rounded-3xl border border-[#EAE2D6] bg-[#FDFBF7] shadow-[0_30px_80px_-40px_rgba(14,58,93,0.45)]">
      <div
        aria-hidden
        className="h-3.5 border-b-[3px] border-[#1C1410]"
        style={{ background: "repeating-linear-gradient(90deg,#0E3A5D 0 52px,#FDFBF7 52px 56px)" }}
      />
      <div className="p-6 sm:p-8">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#6B3A1F]">
          Qual é o teto da sua academia?
        </p>
        <h3 className="mt-2 font-display text-3xl font-extrabold leading-tight tracking-tight text-[#0E3A5D]">
          Seu tatame comporta mais alunos{" "}
          <span className="text-[#FF7A1A]">do que você imagina.</span>
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Mexa nas barras e veja quanto sua academia pode faturar lotada.
        </p>

        <div className="mt-6 space-y-4">
          <Barra
            id="teto-m2"
            rotulo="Tamanho do seu tatame"
            valor={m2}
            min={30}
            max={400}
            passo={5}
            formato={(v) => `${v} m²`}
            aoMudar={mexer(setM2)}
          />
          <Barra
            id="teto-alunos"
            rotulo="Alunos que você tem hoje"
            valor={alunos}
            min={0}
            max={Math.max(400, alunos)}
            passo={1}
            formato={String}
            aoMudar={mexer(setAlunos)}
          />
          <Barra
            id="teto-mensalidade"
            rotulo="Valor da mensalidade"
            valor={mensalidade}
            min={50}
            max={Math.max(400, mensalidade)}
            passo={10}
            formato={brl}
            aoMudar={mexer(setMensalidade)}
          />
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          {caixas.map((c) => (
            <div key={c.rotulo} className="rounded-2xl border border-[#EAE2D6] bg-white p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#8A7B6B]">
                {c.rotulo}
              </p>
              <p className="tabular-nums mt-1 font-display text-2xl font-extrabold text-[#0E3A5D]">
                {c.valor}
              </p>
              <p className="text-xs text-muted-foreground">{c.apoio}</p>
            </div>
          ))}
        </div>

        <div className="mt-3 rounded-2xl bg-[#0E3A5D] p-5 text-white" aria-live="polite">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#B9D2E6]">
            Lotado, seu tatame fatura
          </p>
          <p className="tabular-nums mt-1 font-display text-4xl font-extrabold tracking-tight">
            {brl(r.faturaLotado)}/mês
          </p>
          <div
            className="mt-4 h-3 overflow-hidden rounded-full bg-white/20"
            role="progressbar"
            aria-valuenow={r.usoPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Uso do tatame"
          >
            <div
              className="h-full rounded-full bg-[#FF7A1A] transition-all duration-300"
              style={{ width: `${r.usoPct}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-[#D7E6F2]">
            {alunos >= r.teto
              ? "Seu tatame está lotado. O próximo passo é subir o ticket ou abrir horário."
              : `Você está usando ${r.usoPct}% do seu tatame. São ${brl(Math.max(0, (r.teto - alunos) * mensalidade))} por mês esperando do lado de fora.`}
          </p>
        </div>

        <div
          className="mt-3 flex gap-3 rounded-2xl border-[1.5px] border-[#FDBA74] bg-[#FFF7ED] p-4"
          aria-live="polite"
        >
          <span
            aria-hidden
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#FF7A1A] font-display text-lg font-black text-white"
          >
            F
          </span>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wide text-[#7C2D12]">
              FlowFight pensa com você
            </p>
            <p className="mt-1 text-[15px] leading-relaxed text-[#431407]">
              {conselhoDoTeto(m2, alunos, mensalidade)}
            </p>
          </div>
        </div>

        <div
          aria-hidden
          className="mt-5 flex h-2 overflow-hidden rounded-full border border-[#EAE2D6]"
        >
          {["#FFFFFF", "#2563EB", "#9333EA", "#6B3A1F", "#111111"].map((c) => (
            <span key={c} className="flex-1" style={{ background: c }} />
          ))}
        </div>
      </div>
    </div>
  );
}
