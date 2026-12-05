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
  /**
   * Idempotência por `idEvento` (reenvio da fila da VPS após timeout/queda). Sem migration não há coluna única no banco,
   * então a rota passa um cache em memória do processo (`criarCacheIdempotencia`): reenvio devolve a resposta original e NÃO
   * repete `facial_attempts_logs`, `facial_events` nem o aviso aos professores. Reinício do servidor zera o cache; a
   * presença em si continua protegida por UNIQUE(student_id, attended_on).
   */
  idempotencia?: CacheIdempotencia | undefined;
}

type RespostaGuardada = { corpo: unknown; status: number };
export type CacheIdempotencia = Map<string, { expiraEm: number; resposta: Promise<RespostaGuardada> }>;

const CACHE_MAXIMO = 5000;

export function criarCacheIdempotencia(): CacheIdempotencia {
  return new Map();
}

/** Remove vencidos e, passando do limite, os mais antigos (Map preserva a ordem de inserção). */
function podar(cache: CacheIdempotencia, agora: number): void {
  for (const [chave, v] of cache) if (v.expiraEm <= agora) cache.delete(chave);
  while (cache.size > CACHE_MAXIMO) {
    const primeira = cache.keys().next().value;
    if (primeira === undefined) break;
    cache.delete(primeira);
  }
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

  const idem = deps.idempotencia;
  if (!idem) {
    const r = await processar(corpo.data, ocorreuEm, deps);
    return json(r.corpo, r.status);
  }
  const instante = agora.getTime();
  podar(idem, instante);
  const existente = idem.get(corpo.data.idEvento);
  if (existente) {
    const r = await existente.resposta;
    return json(r.corpo, r.status);
  }
  const resposta = processar(corpo.data, ocorreuEm, deps);
  idem.set(corpo.data.idEvento, { expiraEm: instante + IDADE_MAXIMA_MS, resposta });
  const r = await resposta;
  // Só respostas definitivas ficam guardadas: erro interno (500) deve poder ser reenviado.
  if (r.status !== 200) idem.delete(corpo.data.idEvento);
  return json(r.corpo, r.status);
}

async function processar(
  corpo: z.infer<typeof CORPO>,
  ocorreuEm: Date,
  deps: FacialMatchDeps,
): Promise<RespostaGuardada> {
  try {
    const resultado = await deps.registrar({
      studentId: corpo.studentId,
      similarity: corpo.similarity,
      terminalId: corpo.terminalId,
      now: ocorreuEm,
    });

    try {
      await deps.logar({
        studentId: corpo.studentId,
        similarity: corpo.similarity,
        terminalId: corpo.terminalId,
        status: resultado.status,
        inferenciaMs: corpo.inferenciaMs ?? null,
        rostos: corpo.rostos ?? null,
      });
    } catch (erro) {
      console.error("[facial-match] falha ao registrar log técnico:", erro);
    }

    if (resultado.status === "PRESENCA_COM_PENDENCIA" && deps.aoPresencaComPendencia) {
      try {
        await deps.aoPresencaComPendencia({
          studentId: corpo.studentId,
          turmaId: resultado.turmaId,
          terminalId: corpo.terminalId,
        });
      } catch (erro) {
        console.error("[facial-match] falha ao avisar os professores:", erro);
      }
    }

    return {
      corpo: { status: resultado.status, primeiroNome: resultado.primeiroNome, turma: resultado.turma },
      status: 200,
    };
  } catch (erro) {
    console.error("[facial-match] erro interno:", erro);
    return { corpo: { erro: "interno" }, status: 500 };
  }
}
