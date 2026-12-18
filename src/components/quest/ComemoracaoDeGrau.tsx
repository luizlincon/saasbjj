import { useEffect, useState } from "react";
import { beltLabel, coresDaFaixa, type Belt } from "@/lib/checkmat";
import { Button } from "@/components/ui/button";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import { FaixaDoAluno } from "./FaixaDoAluno";
import { barramentoDoJogo } from "@/lib/quest-engine";
import { texto } from "@/lib/quest-textos";

const CONFETES = Array.from({ length: 28 }, (_, i) => ({
  esquerda: `${(i * 37) % 100}%`,
  atraso: `${(i % 7) * 0.12}s`,
  duracao: `${2.2 + (i % 5) * 0.3}s`,
}));

const chave = (studentId: string) => `checkmat-quest:graduacao:${studentId}`;

/** Lê o que o aluno já tinha visto; qualquer falha do navegador (modo privado, bloqueio) vira "nada visto". */
function lerVisto(studentId: string): string | null {
  try {
    return window.localStorage.getItem(chave(studentId));
  } catch {
    return null;
  }
}
function gravarVisto(studentId: string, valor: string) {
  try {
    window.localStorage.setItem(chave(studentId), valor);
  } catch {
    /* sem armazenamento: só não comemora de novo na próxima visita */
  }
}

/**
 * Comemoração quando a faixa ou o grau REAL do aluno muda (confirmado pelo professor). Guarda no navegador o último estado visto;
 * na primeira visita só registra (não comemora o que já era antigo). Pura festa: não altera nada de graduação.
 */
export function ComemoracaoDeGrau({ aluno }: { aluno: QuestDoAluno }) {
  const [aberta, setAberta] = useState<{ faixaNova: boolean } | null>(null);
  const atual = `${aluno.faixa}:${aluno.grau}`;

  useEffect(() => {
    const visto = lerVisto(aluno.studentId);
    gravarVisto(aluno.studentId, atual);
    if (visto && visto !== atual) {
      setAberta({ faixaNova: visto.split(":")[0] !== aluno.faixa });
      barramentoDoJogo.emitir("GRADUATION_UNLOCKED", { cor: coresDaFaixa(aluno.faixa as Belt).base, chave: `grau:${aluno.studentId}:${atual}` });
    }
  }, [aluno.studentId, aluno.faixa, atual]);

  useEffect(() => {
    if (!aberta) return;
    const t = window.setTimeout(() => setAberta(null), 9000);
    return () => window.clearTimeout(t);
  }, [aberta]);

  if (!aberta) return null;
  // O confete usa a cor da faixa nova (faixa preta, que some no fundo escuro, usa o branco) com o laranja da FlowFight.
  const corDaFaixa = coresDaFaixa(aluno.faixa as Belt).base;
  const paleta = [corDaFaixa === "#0D0D0F" ? "#F7F3EA" : corDaFaixa, "#B99A5B", "#F7F3EA", "#D8C08E"];
  const kids = aluno.tipo === "kids";
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={aberta.faixaNova ? "Nova faixa" : "Novo grau"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {CONFETES.map((c, i) => (
          <span
            key={i}
            className="quest-confete"
            style={{
              left: c.esquerda,
              animationDelay: c.atraso,
              animationDuration: c.duracao,
              background: paleta[i % paleta.length],
            }}
          />
        ))}
      </div>
      <div className="quest-pop relative w-full max-w-sm rounded-2xl border border-[#B99A5B]/60 bg-card p-6 text-center shadow-2xl">
        <p className="eyebrow text-[#B99A5B]">{aberta.faixaNova ? "Nova faixa!" : "Novo grau!"}</p>
        <p className="mt-1 font-display text-2xl">
          {texto("festaGrauTitulo", aluno.tipo)}
        </p>
        <div className="quest-pulo mt-4 text-left">
          <FaixaDoAluno faixa={aluno.faixa as Belt} grau={aluno.grau} grande />
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {beltLabel(aluno.faixa as Belt, aluno.grau)}, confirmado pelo seu professor. Boa jornada
          com o Flowzinho!
        </p>
        <Button className="mt-4 w-full" onClick={() => setAberta(null)}>
          Continuar
        </Button>
      </div>
    </div>
  );
}
