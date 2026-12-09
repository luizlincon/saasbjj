import { createHash } from "node:crypto";
import {
  eventoAindaValeNoMeta,
  idDoEvento,
  limparRastreio,
  montarEventoDaApi,
  type EventoDoMeta,
  type RastreioDoNavegador,
} from "@/lib/meta-eventos";
import { decifrar } from "./trafego-pago.server";

/**
 * API de Conversões do Meta (só servidor). Lê a conexão guardada em Tráfego pago (pixel + token cifrado) e manda Lead,
 * InitiateCheckout e Purchase. REGRA DE OURO: nada aqui pode derrubar cadastro, matrícula ou webhook de pagamento, então todo ponto de
 * entrada público (`*SemFalhar`) engole o erro e só registra no log. Sem pixel/token configurado, não faz nada (e não é erro).
 */

type Admin = any;

const VERSAO_META = () => process.env["META_GRAPH_VERSION"] || "v23.0";
const hashSha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export interface DepsCapi {
  fetchFn?: typeof fetch;
  segredoMestre?: string | undefined;
  agora?: () => Date;
}

interface ConexaoMeta {
  pixelId: string;
  token: string;
  codigoDeTeste: string | null;
}

async function conexaoDoMeta(admin: Admin, segredoMestre: string | undefined): Promise<ConexaoMeta | null> {
  const { data, error } = await admin.from("trafego_conexoes").select("publicos, segredos_cifrados").eq("plataforma", "meta").maybeSingle();
  if (error || !data) return null;
  const publicos = (data.publicos ?? {}) as Record<string, string>;
  const pixelId = publicos["pixel_id"];
  if (!pixelId) return null;
  let segredos: Record<string, string>;
  try {
    segredos = decifrar(data.segredos_cifrados, segredoMestre);
  } catch {
    return null;
  }
  if (!segredos["token"]) return null;
  return { pixelId, token: segredos["token"], codigoDeTeste: publicos["codigo_de_teste"] || null };
}

/** O ID do Pixel é público (vai no código da página). Nunca devolve token. `null` = sem pixel configurado. */
export async function pixelPublico(admin: Admin): Promise<string | null> {
  try {
    const { data } = await admin.from("trafego_conexoes").select("publicos").eq("plataforma", "meta").maybeSingle();
    const id = ((data?.publicos ?? {}) as Record<string, string>)["pixel_id"];
    return id && /^\d{5,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export type ResultadoEnvio = { enviado: true } | { enviado: false; motivo: string };

/** Envia eventos ao Meta. Nunca lança; o motivo da falha vai no resultado (e nunca contém o token). */
export async function enviarParaMeta(admin: Admin, eventos: EventoDoMeta[], deps: DepsCapi = {}): Promise<ResultadoEnvio> {
  const agora = (deps.agora ?? (() => new Date()))();
  const validos = eventos.filter((e) => eventoAindaValeNoMeta(e.tempo, agora.getTime()));
  if (validos.length === 0) return { enviado: false, motivo: "evento_antigo" };
  try {
    const c = await conexaoDoMeta(admin, deps.segredoMestre ?? process.env["TRAFEGO_CRYPTO_KEY"]);
    if (!c) return { enviado: false, motivo: "sem_conexao" };
    const corpo = {
      data: validos.map((e) => montarEventoDaApi(e, hashSha256)),
      ...(c.codigoDeTeste ? { test_event_code: c.codigoDeTeste } : {}),
    };
    const r = await (deps.fetchFn ?? fetch)(`https://graph.facebook.com/${VERSAO_META()}/${encodeURIComponent(c.pixelId)}/events`, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) {
      const j = (await r.json().catch(() => ({}))) as { error?: { message?: string } };
      const msg = String(j.error?.message ?? `erro ${r.status}`).split(c.token).join("[token]");
      console.error("[meta-capi] o Meta recusou o evento:", msg);
      return { enviado: false, motivo: msg };
    }
    return { enviado: true };
  } catch (e) {
    console.error("[meta-capi] falha ao enviar:", (e as Error).message);
    return { enviado: false, motivo: "falha_de_rede" };
  }
}

// ------------------------------------------------------------------------------------------------ atribuição

export interface OrigemDaRequisicao {
  ip?: string | null | undefined;
  userAgent?: string | null | undefined;
}

export interface AtribuicaoParaGravar {
  enrollmentId?: string | undefined;
  experimentalId?: string | undefined;
  studentId?: string | undefined;
  rastreio: RastreioDoNavegador;
  origem: OrigemDaRequisicao;
}

/** Guarda de onde a pessoa veio (cliques do anúncio, UTM, ids do navegador). Uma linha por matrícula / aula experimental. */
export async function gravarAtribuicao(admin: Admin, a: AtribuicaoParaGravar): Promise<void> {
  if (!a.enrollmentId && !a.experimentalId) return;
  const r = a.rastreio;
  const linha = {
    enrollment_id: a.enrollmentId ?? null,
    experimental_id: a.experimentalId ?? null,
    student_id: a.studentId ?? null,
    fbp: r.fbp ?? null,
    fbc: r.fbc ?? null,
    utm_source: r.utm_source ?? null,
    utm_medium: r.utm_medium ?? null,
    utm_campaign: r.utm_campaign ?? null,
    utm_content: r.utm_content ?? null,
    utm_term: r.utm_term ?? null,
    pagina: r.url ?? null,
    ip: a.origem.ip && a.origem.ip !== "desconhecido" ? a.origem.ip : null,
    user_agent: a.origem.userAgent?.slice(0, 400) ?? null,
  };
  const { error } = await admin.from("rastreio_atribuicoes").insert(linha);
  // 23505 = já existe (reenvio do mesmo formulário): tudo bem. Tabela ausente (migration pendente) também não é problema do usuário.
  if (error && error.code !== "23505" && error.code !== "42P01") console.error("[rastreio] não consegui gravar a atribuição:", error.message);
}

const contextoDoEvento = (r: RastreioDoNavegador, o: OrigemDaRequisicao) => ({
  ip: o.ip && o.ip !== "desconhecido" ? o.ip : null,
  userAgent: o.userAgent ?? null,
  fbp: r.fbp,
  fbc: r.fbc,
});

// ------------------------------------------------------------------------------------------------ Lead (aula experimental)

export async function enviarLeadSemFalhar(
  admin: Admin,
  args: { experimentalId: string; nome: string; telefone: string; email?: string | null | undefined; rastreio: unknown; origem: OrigemDaRequisicao },
  deps: DepsCapi = {},
): Promise<void> {
  try {
    const rastreio = limparRastreio(args.rastreio);
    await gravarAtribuicao(admin, { experimentalId: args.experimentalId, rastreio, origem: args.origem });
    const agora = (deps.agora ?? (() => new Date()))();
    await enviarParaMeta(
      admin,
      [
        {
          nome: "Lead",
          eventId: rastreio.eventId ?? idDoEvento("Lead", args.experimentalId),
          tempo: agora.getTime() / 1000,
          url: rastreio.url,
          pessoa: { nome: args.nome, telefone: args.telefone, email: args.email, idExterno: args.experimentalId },
          contexto: contextoDoEvento(rastreio, args.origem),
          extras: { content_name: "Aula experimental" },
        },
      ],
      deps,
    );
    await admin.from("rastreio_atribuicoes").update({ evento_lead_em: agora.toISOString() }).eq("experimental_id", args.experimentalId).is("evento_lead_em", null);
  } catch (e) {
    console.error("[meta-capi] Lead falhou:", (e as Error).message);
  }
}

// ------------------------------------------------------------------------------------------------ InitiateCheckout (matrícula)

export async function enviarCheckoutSemFalhar(
  admin: Admin,
  args: { enrollmentId: string; studentId: string; nome: string; telefone?: string | null | undefined; email?: string | null | undefined; valor: number; rastreio: unknown; origem: OrigemDaRequisicao },
  deps: DepsCapi = {},
): Promise<void> {
  try {
    const rastreio = limparRastreio(args.rastreio);
    await gravarAtribuicao(admin, { enrollmentId: args.enrollmentId, studentId: args.studentId, rastreio, origem: args.origem });
    const agora = (deps.agora ?? (() => new Date()))();
    await enviarParaMeta(
      admin,
      [
        {
          nome: "InitiateCheckout",
          eventId: rastreio.eventId ?? idDoEvento("InitiateCheckout", args.enrollmentId),
          tempo: agora.getTime() / 1000,
          url: rastreio.url,
          pessoa: { nome: args.nome, telefone: args.telefone, email: args.email, idExterno: args.studentId },
          contexto: contextoDoEvento(rastreio, args.origem),
          valor: args.valor,
          extras: { content_name: "Matrícula" },
        },
      ],
      deps,
    );
    await admin.from("rastreio_atribuicoes").update({ evento_checkout_em: agora.toISOString() }).eq("enrollment_id", args.enrollmentId).is("evento_checkout_em", null);
  } catch (e) {
    console.error("[meta-capi] InitiateCheckout falhou:", (e as Error).message);
  }
}

// ------------------------------------------------------------------------------------------------ Purchase (1ª mensalidade paga)

/**
 * Purchase quando a 1ª MENSALIDADE de uma matrícula que veio de anúncio é paga (a taxa de matrícula sozinha e produtos não contam,
 * como na comissão do afiliado). Uma vez por matrícula: a vaga é reservada com um update condicional ANTES de enviar, então
 * reenvio do webhook nunca duplica; se o envio falha, a reserva é devolvida e o próximo aviso do Asaas tenta de novo.
 */
export async function enviarCompraSemFalhar(admin: Admin, chargeId: string, prefixoTaxa: string, deps: DepsCapi = {}): Promise<void> {
  let reservada: string | null = null;
  try {
    const { data: charge } = await admin.from("charges").select("id, student_id, enrollment_id, product_id, amount, description").eq("id", chargeId).maybeSingle();
    if (!charge?.enrollment_id || charge.product_id) return;
    if (String(charge.description ?? "").startsWith(prefixoTaxa)) return;

    const agora = (deps.agora ?? (() => new Date()))();
    const { data: reserva } = await admin
      .from("rastreio_atribuicoes")
      .update({ evento_compra_em: agora.toISOString() })
      .eq("enrollment_id", charge.enrollment_id)
      .is("evento_compra_em", null)
      .select("id, fbp, fbc, pagina, ip, user_agent");
    const a = ((reserva ?? []) as Array<Record<string, string | null>>)[0];
    if (!a) return; // sem origem de anúncio registrada, ou já enviado
    reservada = a["id"] ?? null;

    const { data: aluno } = await admin
      .from("students")
      .select("full_name, email, phone, guardian_students(guardians(full_name, email, phone))")
      .eq("id", charge.student_id)
      .maybeSingle();
    const resp = ((aluno?.guardian_students ?? []) as Array<{ guardians: { full_name: string | null; email: string | null; phone: string | null } | null }>)[0]?.guardians ?? null;
    const r = await enviarParaMeta(
      admin,
      [
        {
          nome: "Purchase",
          eventId: idDoEvento("Purchase", String(charge.enrollment_id)),
          tempo: agora.getTime() / 1000,
          url: a["pagina"] ?? undefined,
          pessoa: {
            nome: aluno?.full_name ?? resp?.full_name,
            email: aluno?.email || resp?.email,
            telefone: aluno?.phone || resp?.phone,
            idExterno: String(charge.student_id ?? ""),
          },
          contexto: { ip: a["ip"], userAgent: a["user_agent"], fbp: a["fbp"] ?? undefined, fbc: a["fbc"] ?? undefined },
          valor: Number(charge.amount),
          extras: { content_name: "1ª mensalidade" },
        },
      ],
      deps,
    );
    if (!r.enviado) {
      // Falhou de verdade: devolve a reserva para o próximo aviso tentar. Sem conexão configurada também devolve (não perde o evento
      // de quem pagar depois que o pixel for ligado, dentro dos 7 dias do Meta).
      await admin.from("rastreio_atribuicoes").update({ evento_compra_em: null }).eq("id", reservada);
    }
  } catch (e) {
    console.error("[meta-capi] Purchase falhou:", (e as Error).message);
    if (reservada) await admin.from("rastreio_atribuicoes").update({ evento_compra_em: null }).eq("id", reservada).then(() => undefined, () => undefined);
  }
}
