import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import type { MedalhaDoAluno } from "@/services/quest-medalhas.server";
import { MedalhaEmblema } from "./MedalhaEmblema";
import { ROTULO_RARIDADE } from "@/lib/quest-medalhas";
import { barramentoDoJogo } from "@/lib/quest-engine";
import { texto } from "@/lib/quest-textos";

const CORES = ["#B99A5B", "#D8C08E", "#EAB308", "#16A34A", "#1D4ED8", "#F7F3EA"];
const CONFETES = Array.from({ length: 28 }, (_, i) => ({
  esquerda: `${(i * 37) % 100}%`,
  atraso: `${(i % 7) * 0.12}s`,
  duracao: `${2.2 + (i % 5) * 0.3}s`,
  cor: CORES[i % CORES.length]!,
}));

/**
 * Comemoração das medalhas conquistadas AGORA (o servidor marca `nova` só na consulta que concedeu). Se forem várias, uma de cada vez.
 * Guarda em memória o que já festejou: a atualização automática da tela nunca repete a festa. Pura festa, não altera nada.
 */
export function ComemoracaoDeMedalha({ aluno }: { aluno: QuestDoAluno }) {
  const festejadas = useRef(new Set<string>());
  const [fila, setFila] = useState<MedalhaDoAluno[]>([]);
  const novas = (aluno.medalhas?.lista ?? []).filter((m) => m.nova);
  const chave = novas.map((m) => m.id).join(",");

  useEffect(() => {
    const aFestejar = novas.filter((m) => !festejadas.current.has(m.id));
    if (aFestejar.length === 0) return;
    for (const m of aFestejar) festejadas.current.add(m.id);
    setFila((f) => [...f, ...aFestejar]);
    // `novas` vem da mesma lista que `chave` resume: reage só quando o conjunto muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const idAtual = fila[0]?.id;
  // Cada medalha nova da fila ganha o seu som (se a pessoa ligou o som).
  useEffect(() => {
    if (idAtual) barramentoDoJogo.emitir("MEDAL_UNLOCKED", { chave: `medalha:${idAtual}` });
  }, [idAtual]);

  const atual = fila[0];
  const seguinte = () => setFila((f) => f.slice(1));

  return (
    <AnimatePresence>
    {atual && (
    <motion.div
      key="fundo"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      role="dialog"
      aria-modal="true"
      aria-label="Nova medalha"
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
      <AnimatePresence mode="wait">
      <motion.div
        key={atual.id}
        initial={{ opacity: 0, scale: 0.8, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: -12 }}
        transition={{ type: "spring", stiffness: 260, damping: 20 }}
        className="relative w-full max-w-sm rounded-2xl border border-[#B99A5B]/60 bg-card p-6 text-center shadow-2xl"
      >
        <p className="eyebrow text-[#B99A5B]">Nova medalha!</p>
        <p className="mt-1 font-display text-2xl">
          {texto("festaMedalhaTitulo", aluno.tipo)}
        </p>
        <motion.div
          className="mt-5 flex justify-center"
          initial={{ scale: 0, rotate: -40 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 200, damping: 12, delay: 0.15 }}
        >
          <MedalhaEmblema
            icone={atual.icone}
            imagem={atual.imagem}
            raridade={atual.raridade}
            conquistada
            reluzir
            tamanho="lg"
          />
        </motion.div>
        <p className="mt-4 font-display text-xl">{atual.nome}</p>
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {ROTULO_RARIDADE[atual.raridade]}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">{atual.descricao}</p>
        {atual.gasRecompensa > 0 && (
          <p className="num mt-2 text-sm font-semibold text-[#B99A5B]">
            +{atual.gasRecompensa} GÁS
          </p>
        )}
        <Button className="mt-5 w-full" onClick={seguinte}>
          {fila.length > 1 ? `Próxima medalha (${fila.length - 1})` : "Continuar"}
        </Button>
      </motion.div>
      </AnimatePresence>
    </motion.div>
    )}
    </AnimatePresence>
  );
}
