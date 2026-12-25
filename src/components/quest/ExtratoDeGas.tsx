import { useEffect, useState } from "react";
import { Zap } from "lucide-react";
import { gasNovo, rotuloOrigem } from "@/lib/checkmat-quest";
import { barramentoDoJogo } from "@/lib/quest-engine";
import { dateBR } from "@/lib/format";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";

const chave = (studentId: string) => `quest-gas-visto:${studentId}`;

function lerVisto(studentId: string): number | null {
  try {
    const bruto = localStorage.getItem(chave(studentId));
    const n = bruto === null ? NaN : Number(bruto);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/**
 * Faixa de comemoração: aparece quando entrou GÁS desde a última visita deste aparelho (a primeira visita só guarda o saldo).
 * O "visto" é lido UMA vez ao montar (o painel usa `key` por aluno), então o efeito de guardar o saldo não apaga a faixa.
 */
export function FeedbackDeGas({ aluno }: { aluno: QuestDoAluno }) {
  const [visto] = useState(() => lerVisto(aluno.studentId));
  const [oculto, setOculto] = useState(false);
  const novo = gasNovo(aluno.gas, visto);

  useEffect(() => {
    try {
      localStorage.setItem(chave(aluno.studentId), String(aluno.gas));
    } catch {
      /* sem armazenamento: só não comemora da próxima vez */
    }
  }, [aluno.studentId, aluno.gas]);

  useEffect(() => {
    if (novo === 0) return;
    barramentoDoJogo.emitir("GAS_RECEIVED", { quantidade: novo, chave: `gas:${aluno.studentId}:${aluno.gas}` });
    const t = window.setTimeout(() => setOculto(true), 9000);
    return () => window.clearTimeout(t);
  }, [novo]);

  if (novo === 0 || oculto) return null;
  return (
    <div role="status" className="quest-pop flex items-center gap-3 rounded-xl border border-[#FF7A1A]/60 bg-[#FF7A1A]/10 px-4 py-3">
      <span aria-hidden className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FF7A1A] text-black">
        <Zap className="h-5 w-5" />
      </span>
      <div>
        <p className="font-display text-lg leading-tight">+{novo} GÁS!</p>
        <p className="text-sm text-muted-foreground">Presença confirmada. O Flowzinho agradece o treino.</p>
      </div>
    </div>
  );
}

/** Extrato: data, origem, aula, quantidade e saldo depois de cada lançamento. */
export function ExtratoDeGas({ aluno, gasPorPresenca = 10 }: { aluno: QuestDoAluno; gasPorPresenca?: number }) {
  const extrato = aluno.extrato;
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <Zap className="h-4 w-4 text-[#FF7A1A]" aria-hidden />
        <h2 className="font-display text-lg">Extrato de GÁS</h2>
      </div>
      {extrato === null ? (
        <p className="mt-2 text-sm text-muted-foreground">O extrato detalhado chega em instantes. Seu saldo já vale: {aluno.gas} GÁS.</p>
      ) : extrato.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Ainda não há lançamentos. A cada presença confirmada na academia, entram {gasPorPresenca} GÁS.</p>
      ) : (
        <ol className="mt-3 divide-y divide-border">
          {extrato.map((l) => (
            <li key={l.seq} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {rotuloOrigem(l.origem)}
                  {l.turma ? <span className="font-normal text-muted-foreground"> · {l.turma}</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {dateBR(l.data)} · {l.descricao}
                </p>
              </div>
              <div className="text-right">
                <p className={`num text-sm font-bold ${l.quantidade > 0 ? "text-[#FF7A1A]" : "text-destructive"}`}>
                  {l.quantidade > 0 ? "+" : ""}
                  {l.quantidade}
                </p>
                <p className="num text-xs text-muted-foreground">saldo {l.saldoApos}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
