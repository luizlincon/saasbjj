import { z } from "zod";
import { segredoConfere } from "@/lib/facial-auth.server";
import type { EntradaPresenca, ResultadoPresenca } from "./facial-attendance.server";

/**
 * Lógica da rota `POST /api/public/facial-match`, chamada pela VPS quando confirma um aluno.
 * Separada da rota para ser testável sem banco nem servidor.
 */

export interface FacialMatchDeps {
  /** Valor esperado de `x-facial-secret` (`FACIAL_SHARED_SECRET`). Sem ele, tudo é recusado. */
  segredo: string | undefined;
  registrar: (entrada: EntradaPresenca) => Promise<ResultadoPresenca>;
  logar: (evento: {
    studentId: string;
    similarity: number;
    terminalId: string;
    status: string;
    /** Tempo de reconhecimento no serviço da VPS e rostos no quadro (opcionais: só quando o serviço envia). */
    inferenciaMs: number | null;
    rostos: number | null;
  }) => Promise<void>;
  /** Chamado só quando a presença foi registrada com pendência financeira (avisa os professores). Falha é logada, nunca derruba a resposta. */
  aoPresencaComPendencia?:
    | ((evento: { studentId: string; turmaId: string | null; terminalId: string }) => Promise<void>)
    | undefined;
  /** Relógio injetável para teste. */
  agora?: () => Date;
}

const CORPO = z.object({
  idEvento: z.string().uuid(),
  studentId: z.string().uuid(),
  similarity: z.number().min(-1).max(1),
  terminalId: z.string().min(1).max(32),
  occurredAt: z.string().datetime({ offset: true }),
  inferenciaMs: z.number().int().min(0).max(600_000).optional(),
  rostos: z.number().int().min(0).max(50).optional(),
});

/** Resultado gravado no registro técnico: "match" só quando a presença foi aceita; senão o motivo real da recusa. */
export function resultadoDoLog(status: string): string {
  return status === "PRESENCA_REGISTRADA" || status === "PRESENCA_COM_PENDENCIA" || status === "ALREADY_PRESENT"
    ? "match"
    : status.toLowerCase();
}

/** Reenvio da fila da VPS pode atrasar, mas não indefinidamente: passado de 24 h a presença é recusada. */
const IDADE_MAXIMA_MS = 24 * 60 * 60 * 1000;
/** Tolerância a relógios levemente adiantados. */
const FUTURO_MAXIMO_MS = 5 * 60 * 1000;

function json(corpo: unknown, status: number): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export async function handleFacialMatch(request: Request, deps: FacialMatchDeps): Promise<Response> {
  if (!segredoConfere(request.headers.get("x-facial-secret"), deps.segredo)) {
    return json({ erro: "nao_autorizado" }, 401);
  }

  let bruto: unknown;
  try {
    bruto = await request.json();
  } catch {
    return json({ erro: "corpo_invalido" }, 400);
  }
  const corpo = CORPO.safeParse(bruto);
  if (!corpo.success) return json({ erro: "corpo_invalido" }, 400);

  const ocorreuEm = new Date(corpo.data.occurredAt);
  const agora = (deps.agora ?? (() => new Date()))();
  const idade = agora.getTime() - ocorreuEm.getTime();
  if (idade > IDADE_MAXIMA_MS || idade < -FUTURO_MAXIMO_MS) {
    return json({ erro: "occurredAt_fora_da_janela" }, 400);
  }

  try {
    const resultado = await deps.registrar({
      studentId: corpo.data.studentId,
      similarity: corpo.data.similarity,
      terminalId: corpo.data.terminalId,
      now: ocorreuEm,
    });

    try {
      await deps.logar({
        studentId: corpo.data.studentId,
        similarity: corpo.data.similarity,
        terminalId: corpo.data.terminalId,
        status: resultado.status,
        inferenciaMs: corpo.data.inferenciaMs ?? null,
        rostos: corpo.data.rostos ?? null,
      });
    } catch (erro) {
      console.error("[facial-match] falha ao registrar log técnico:", erro);
    }

    if (resultado.status === "PRESENCA_COM_PENDENCIA" && deps.aoPresencaComPendencia) {
      try {
        await deps.aoPresencaComPendencia({
          studentId: corpo.data.studentId,
          turmaId: resultado.turmaId,
          terminalId: corpo.data.terminalId,
        });
      } catch (erro) {
        console.error("[facial-match] falha ao avisar os professores:", erro);
      }
    }

    return json(
      { status: resultado.status, primeiroNome: resultado.primeiroNome, turma: resultado.turma },
      200,
    );
  } catch (erro) {
    console.error("[facial-match] erro interno:", erro);
    return json({ erro: "interno" }, 500);
  }
}
