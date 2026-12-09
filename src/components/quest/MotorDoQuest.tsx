import { useEffect, useRef, useState } from "react";
import { barramentoDoJogo, perfilDoEvento, potenciaDoAparelho, type PerfilDeEfeito } from "@/lib/quest-engine";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import { temWebGL, type EfeitoAtivo } from "./CamadaDeEfeitos";
import { tocarSom } from "./som";

const chaveNivel = (studentId: string) => `checkmat-quest:nivel:${studentId}`;

function potenciaAgora() {
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }) : undefined;
  return potenciaDoAparelho({
    reduzirMovimento: typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    nucleos: nav?.hardwareConcurrency,
    memoriaGb: nav?.deviceMemory,
    economiaDeDados: nav?.connection?.saveData,
    semWebGL: typeof document !== "undefined" && !temWebGL(),
  });
}

/**
 * CheckmatQuestGameEngine (lado do navegador): escuta o barramento, toca o som do evento e devolve o efeito em andamento
 * (partículas, clarão, aura e reação do gorila). Só REAGE a eventos que o servidor já confirmou; nunca grava nem concede nada.
 * Também detecta nível novo comparando o nível que o servidor devolveu com o último visto neste aparelho.
 */
export function useMotorDoQuest(aluno: QuestDoAluno): { efeito: EfeitoAtivo | null; perfil: PerfilDeEfeito | null } {
  const [efeito, setEfeito] = useState<EfeitoAtivo | null>(null);
  const id = useRef(0);

  useEffect(
    () =>
      barramentoDoJogo.ouvir((evento, detalhe) => {
        const perfil = perfilDoEvento(evento, potenciaAgora(), detalhe);
        if (perfil.som) tocarSom(perfil.som);
        id.current += 1;
        setEfeito({ id: id.current, perfil });
      }),
    [],
  );

  useEffect(() => {
    if (!efeito) return;
    const t = window.setTimeout(() => setEfeito((e) => (e && e.id === efeito.id ? null : e)), efeito.perfil.duracaoMs);
    return () => window.clearTimeout(t);
  }, [efeito]);

  // Nível novo: primeira visita só guarda; depois, nível maior que o visto = festa (uma vez, mesmo se a tela atualizar).
  const nivel = aluno.nivel.nivel;
  useEffect(() => {
    try {
      const visto = Number(window.localStorage.getItem(chaveNivel(aluno.studentId)));
      const ja = window.localStorage.getItem(chaveNivel(aluno.studentId)) !== null && Number.isFinite(visto);
      window.localStorage.setItem(chaveNivel(aluno.studentId), String(nivel));
      if (ja && nivel > visto) barramentoDoJogo.emitir("LEVEL_UP", { quantidade: nivel, chave: `nivel:${aluno.studentId}:${nivel}` });
    } catch {
      /* sem armazenamento: só não comemora */
    }
  }, [aluno.studentId, nivel]);

  return { efeito, perfil: efeito?.perfil ?? null };
}
