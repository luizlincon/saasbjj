/**
 * Cliente do serviço de reconhecimento facial (VPS). Apenas servidor.
 * Contrato: docs/superpowers/plans/2026-11-02-reconhecimento-facial-vps.md.
 */

import { academiaParaVps } from "@/lib/facial-auth.server";
import { exigirAcademiaDoContexto } from "@/lib/tenant.server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMEOUT_MS = 15_000;

/** Falha do cadastro biométrico. `foto` (1-based) indica qual foto causou o erro, quando se aplica. */
export class ErroVps extends Error {
  readonly codigo: string;
  readonly foto: number | undefined;
  /** Texto em português que o próprio serviço mandou (qualidade da foto, rosto parecido...), quando houver. */
  readonly mensagem: string | undefined;

  constructor(codigo: string, foto?: number, mensagem?: string) {
    super(codigo);
    this.name = "ErroVps";
    this.codigo = codigo;
    this.foto = foto;
    this.mensagem = mensagem;
  }
}

export interface OpcoesVps {
  /** Padrão: `FACIAL_API_URL`. */
  url?: string | undefined;
  /** Padrão: `FACIAL_SHARED_SECRET`. */
  segredo?: string | undefined;
  /** Padrão: a academia do contexto da requisição (nunca vem do navegador). */
  academiaId?: string;
  fetch?: typeof fetch;
}

function resolver(opts: OpcoesVps): { url: string; segredo: string; academia: string; f: typeof fetch } {
  const url = ("url" in opts ? opts.url : process.env["FACIAL_API_URL"])?.replace(/\/+$/, "");
  const segredo = "segredo" in opts ? opts.segredo : process.env["FACIAL_SHARED_SECRET"];
  if (!url || !segredo) throw new ErroVps("vps_nao_configurada");
  // Cada academia tem o próprio catálogo de rostos na VPS: a chamada diz de qual é.
  const academia = academiaParaVps(opts.academiaId ?? exigirAcademiaDoContexto("biometria"));
  return { url, segredo, academia, f: opts.fetch ?? fetch };
}

async function chamar(
  caminho: string,
  init: { method: string; body?: BodyInit; contentType?: string },
  opts: OpcoesVps,
): Promise<unknown> {
  const { url, segredo, academia, f } = resolver(opts);
  const headers: Record<string, string> = { "x-facial-secret": segredo, "x-academia-id": academia };
  if (init.contentType) headers["content-type"] = init.contentType;

  let res: Response;
  try {
    const requisicao: RequestInit = { method: init.method, headers, signal: AbortSignal.timeout(TIMEOUT_MS) };
    if (init.body !== undefined) requisicao.body = init.body;
    res = await f(`${url}${caminho}`, requisicao);
  } catch {
    throw new ErroVps("vps_indisponivel");
  }

  if (res.status === 401 || res.status === 403) throw new ErroVps("vps_nao_autorizada");
  if (res.status >= 500) throw new ErroVps("vps_indisponivel");
  // Recusas do serviço (foto ruim 422, rosto parecido 409, imagem grande 413): o código e a mensagem dele chegam ao usuário.
  if (res.status === 422 || res.status === 409 || res.status === 413) {
    const corpo = (await res.json().catch(() => ({}))) as { erro?: unknown; mensagem?: unknown };
    throw new ErroVps(
      typeof corpo.erro === "string" ? corpo.erro : "vps_erro",
      undefined,
      typeof corpo.mensagem === "string" ? corpo.mensagem : undefined,
    );
  }
  if (!res.ok) throw new ErroVps("vps_erro");
  return res.json();
}

function exigirUuid(studentId: string): void {
  // Vai direto no caminho da URL: nada além de UUID passa.
  if (!UUID.test(studentId)) throw new ErroVps("aluno_invalido");
}

/** Envia uma foto (JPEG) do aluno. Devolve quantos rostos o aluno tem na VPS depois dela. */
export async function vpsEnviarRosto(
  studentId: string,
  jpeg: Uint8Array,
  opts: OpcoesVps = {},
): Promise<{ rostos: number }> {
  exigirUuid(studentId);
  const corpo = (await chamar(
    `/v1/alunos/${studentId}/rostos`,
    { method: "POST", body: jpeg as unknown as BodyInit, contentType: "image/jpeg" },
    opts,
  )) as { rostos: number };
  return { rostos: corpo.rostos };
}

/** Apaga de verdade vetores e recortes do aluno na VPS (direito de eliminação, LGPD). */
export async function vpsExcluirBiometria(
  studentId: string,
  opts: OpcoesVps = {},
): Promise<{ removidos: number }> {
  exigirUuid(studentId);
  const corpo = (await chamar(`/v1/alunos/${studentId}/biometria`, { method: "DELETE" }, opts)) as {
    removidos: number;
  };
  return { removidos: corpo.removidos };
}

const MENSAGENS: Record<string, string> = {
  nenhum_rosto: "nenhum rosto foi detectado",
  varios_rostos: "há mais de um rosto na imagem",
  rosto_pequeno: "o rosto está pequeno ou distante; aproxime-se da câmera",
  imagem_invalida: "a imagem é inválida",
  quantidade_de_fotos_invalida: "envie de 1 a 8 fotos",
  vps_indisponivel: "o serviço de reconhecimento está indisponível; tente novamente em instantes",
  vps_nao_autorizada: "o portal não está autorizado no serviço de reconhecimento (verifique os segredos)",
  vps_nao_configurada: "o serviço de reconhecimento não está configurado neste servidor",
  aluno_invalido: "identificador de aluno inválido",
  imagem_grande_demais: "a imagem tem resolução alta demais; reduza a foto",
};

/** Texto para o usuário, em português. */
export function mensagemErroVps(erro: ErroVps): string {
  // Texto do próprio serviço (já em português e completo) vence o genérico.
  if (erro.mensagem) return erro.foto ? `Foto ${erro.foto}: ${erro.mensagem}` : erro.mensagem;
  const base = MENSAGENS[erro.codigo] ?? "erro ao falar com o serviço de reconhecimento";
  return erro.foto ? `Foto ${erro.foto}: ${base}.` : `${base.charAt(0).toUpperCase()}${base.slice(1)}.`;
}
