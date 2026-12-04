import { useEffect, useState } from "react";
import { beltLabel, type Belt } from "@/lib/checkmat";
import { Button } from "@/components/ui/button";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import { FaixaDoAluno } from "./FaixaDoAluno";

const CORES = ["#FF7A00", "#FFB366", "#EAB308", "#16A34A", "#1D4ED8", "#F7F3EA"];
const CONFETES = Array.from({ length: 28 }, (_, i) => ({
  esquerda: `${(i * 37) % 100}%`,
  atraso: `${(i % 7) * 0.12}s`,
  duracao: `${2.2 + (i % 5) * 0.3}s`,
  cor: CORES[i % CORES.length]!,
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
    if (visto && visto !== atual) setAberta({ faixaNova: visto.split(":")[0] !== aluno.faixa });
  }, [aluno.studentId, aluno.faixa, atual]);

  useEffect(() => {
    if (!aberta) return;
    const t = window.setTimeout(() => setAberta(null), 9000);
    return () => window.clearTimeout(t);
  }, [aberta]);

  if (!aberta) return null;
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
              background: c.cor,
            }}
          />
        ))}
      </div>
      <div className="quest-pop relative w-full max-w-sm rounded-2xl border border-[#FF7A00]/60 bg-card p-6 text-center shadow-2xl">
        <p className="eyebrow text-[#FF7A00]">{aberta.faixaNova ? "Nova faixa!" : "Novo grau!"}</p>
        <p className="mt-1 font-display text-2xl">
          {kids ? "Parabéns, campeão!" : "Parabéns pela evolução!"}
        </p>
        <div className="mt-4 text-left">
          <FaixaDoAluno faixa={aluno.faixa as Belt} grau={aluno.grau} grande />
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {beltLabel(aluno.faixa as Belt, aluno.grau)}, confirmado pelo seu professor. Boa jornada
          com o Frenzy!
        </p>
        <Button className="mt-4 w-full" onClick={() => setAberta(null)}>
          Continuar
        </Button>
      </div>
    </div>
  );
}
