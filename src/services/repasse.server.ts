// Repasse do saldo do Asaas para a conta PJ (ver `src/lib/repasse.ts`). Só servidor.
// A conta do Asaas é compartilhada com outros projetos: o repasse leva SÓ a soma do livro-caixa (o que o portal recebeu).
import {
  VALOR_MINIMO_REPASSE,
  decidirSaque,
  recebimentoDoEvento,
  repasseDevido,
  somarValores,
  type ConfigRepasse,
  type PedidoDeSaque,
} from "@/lib/repasse";

const MAX_TENTATIVAS = 3;

export interface AsaasRepasse {
  saldo(): Promise<number>;
  transferirPix(d: { value: number; pixAddressKey: string; pixAddressKeyType: ConfigRepasse["tipo"]; description: string; externalReference: string }): Promise<{ id: string; status?: string | null }>;
  buscarTransferencia(id: string): Promise<{ id: string; status?: string | null; failReason?: string | null }>;
}

/** Anota um pagamento recebido no livro-caixa. Idempotente (o Asaas reenvia eventos). Nunca lança: o webhook não pode cair por isso. */
export async function registrarRecebimento(admin: any, payment: unknown, hojeISO: string): Promise<void> {
  try {
    const r = recebimentoDoEvento(payment, hojeISO);
    if (!r) return;
    const { error } = await admin.from("repasse_recebimentos").upsert(
      { asaas_payment_id: r.asaasPaymentId, valor_bruto: r.valorBruto, valor_liquido: r.valorLiquido, forma: r.forma, recebido_em: r.recebidoEm },
      { onConflict: "asaas_payment_id", ignoreDuplicates: true },
    );
    if (error) console.error("[repasse] não anotei o recebimento", r.asaasPaymentId, error);
  } catch (e) {
    console.error("[repasse] falha ao anotar recebimento:", e);
  }
}

/** Pagamento estornado/apagado: sai do livro-caixa se ainda não foi repassado. Nunca lança. */
export async function registrarEstorno(admin: any, payment: unknown): Promise<void> {
  try {
    const id = (payment as { id?: unknown } | null)?.id;
    if (typeof id !== "string" || !id) return;
    const { data, error } = await admin.from("repasse_recebimentos").update({ estornado: true }).eq("asaas_payment_id", id).select("repasse_id");
    if (error) {
      console.error("[repasse] não marquei o estorno", id, error);
      return;
    }
    if ((data ?? []).some((l: { repasse_id: string | null }) => l.repasse_id)) {
      console.error("[repasse] ATENÇÃO: pagamento já repassado foi estornado no Asaas:", id, "(o saldo precisa cobrir)");
    }
  } catch (e) {
    console.error("[repasse] falha ao marcar estorno:", e);
  }
}

/** Devolve ao livro-caixa o que foi reservado para um repasse que não saiu. */
async function liberar(admin: any, repasseId: string) {
  await admin.from("repasse_recebimentos").update({ repasse_id: null }).eq("repasse_id", repasseId);
}

async function marcar(admin: any, repasseId: string, campos: Record<string, unknown>) {
  const { error } = await admin.from("repasses").update(campos).eq("id", repasseId);
  if (error) console.error("[repasse] não atualizei o repasse", repasseId, error);
}

/** Repasses já pedidos ao Asaas: confere se concluíram; os cancelados/falhos devolvem o dinheiro ao livro-caixa. */
async function conciliar(admin: any, asaas: AsaasRepasse): Promise<number> {
  const { data } = await admin.from("repasses").select("id, asaas_transfer_id").eq("status", "enviado").not("asaas_transfer_id", "is", null).limit(20);
  let n = 0;
  for (const r of (data ?? []) as { id: string; asaas_transfer_id: string }[]) {
    try {
      const t = await asaas.buscarTransferencia(r.asaas_transfer_id);
      if (t.status === "DONE") {
        await marcar(admin, r.id, { status: "concluido", erro: null });
        n++;
      } else if (t.status === "CANCELLED" || t.status === "FAILED") {
        await liberar(admin, r.id);
        await marcar(admin, r.id, { status: "falhou", erro: String(t.failReason ?? t.status).slice(0, 400) });
        n++;
      }
    } catch (e) {
      console.error("[repasse] não consegui conferir a transferência", r.asaas_transfer_id, e);
    }
  }
  return n;
}

export interface ResultadoRepasse {
  fase: "desligado" | "fora_da_data" | "ja_feito" | "sem_valor" | "falhou" | "enviado";
  valor?: number;
  conciliados?: number;
  erro?: string;
}

/**
 * Chamado pelo timer. Se hoje é dia de repasse (6, 11, 16, 21, 26 depois das 09:00 de Brasília) e ainda não houve,
 * reserva TODO o livro-caixa pendente de forma atômica, confere o saldo e pede o Pix. Reservar antes de transferir é o que
 * impede dois repasses de levarem o mesmo dinheiro.
 */
export async function executarRepasse(deps: { admin: any; asaas: AsaasRepasse; config: ConfigRepasse; hojeISO: string; minutos: number }): Promise<ResultadoRepasse> {
  const { admin, asaas, config, hojeISO, minutos } = deps;
  if (!config.ligado) return { fase: "desligado" };

  const conciliados = await conciliar(admin, asaas);
  const dataRef = repasseDevido(hojeISO, minutos);
  if (!dataRef) return { fase: "fora_da_data", conciliados };

  const { data: existente } = await admin.from("repasses").select("id, status, tentativas").eq("data_ref", dataRef).maybeSingle();
  let repasseId: string;
  if (existente) {
    if (existente.status !== "falhou" || (existente.tentativas ?? 0) >= MAX_TENTATIVAS) return { fase: "ja_feito", conciliados };
    // Só uma execução reabre a tentativa: a condição no status evita duas ao mesmo tempo.
    const { data: reaberto } = await admin
      .from("repasses")
      .update({ status: "em_andamento", tentativas: (existente.tentativas ?? 0) + 1, erro: null })
      .eq("id", existente.id)
      .eq("status", "falhou")
      .select("id");
    if (!reaberto || reaberto.length === 0) return { fase: "ja_feito", conciliados };
    repasseId = existente.id;
  } else {
    const { data: novo, error } = await admin.from("repasses").insert({ data_ref: dataRef, status: "em_andamento", tentativas: 1 }).select("id").single();
    if (error || !novo) return { fase: "ja_feito", conciliados }; // outra execução criou primeiro (data_ref único)
    repasseId = novo.id;
  }

  // Reserva atômica: só as linhas ainda sem repasse e não estornadas passam a ser deste repasse.
  const { data: linhas, error: eRes } = await admin
    .from("repasse_recebimentos")
    .update({ repasse_id: repasseId })
    .is("repasse_id", null)
    .eq("estornado", false)
    .select("valor_liquido");
  if (eRes) {
    await liberar(admin, repasseId);
    await marcar(admin, repasseId, { status: "falhou", erro: "nao consegui reservar o livro-caixa" });
    return { fase: "falhou", erro: "reserva", conciliados };
  }
  const valor = somarValores(((linhas ?? []) as { valor_liquido: number }[]).map((l) => Number(l.valor_liquido)));
  if (valor < VALOR_MINIMO_REPASSE) {
    await liberar(admin, repasseId);
    await marcar(admin, repasseId, { status: "sem_valor", valor: 0 });
    return { fase: "sem_valor", valor, conciliados };
  }

  try {
    const saldo = await asaas.saldo();
    if (saldo + 0.004 < valor) throw new Error(`saldo do Asaas (${saldo.toFixed(2)}) menor que o repasse (${valor.toFixed(2)})`);
    // O valor fica gravado ANTES do pedido: a validação do Asaas (≈5 s depois) compara com ele.
    await marcar(admin, repasseId, { valor });
    const t = await asaas.transferirPix({
      value: valor,
      pixAddressKey: config.chave,
      pixAddressKeyType: config.tipo,
      description: `Repasse Progressive ${dataRef.split("-").reverse().join("/")}`.slice(0, 140),
      externalReference: repasseId,
    });
    await marcar(admin, repasseId, { status: "enviado", asaas_transfer_id: t.id });
    return { fase: "enviado", valor, conciliados };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 400);
    console.error("[repasse] não consegui repassar:", msg);
    // Recusa clara do Asaas (4xx) ou falta de saldo: nada saiu, dá para tentar de novo. Tempo esgotado/erro de rede/5xx:
    // a transferência PODE ter sido criada. Fica "incerto" (sem nova tentativa automática) para conferir no Asaas: repetir
    // aqui poderia mandar o dinheiro duas vezes.
    const recusaClara = /saldo do Asaas|\b4\d\d\b/.test(msg) && !/\b(408|429)\b/.test(msg);
    if (recusaClara) {
      await liberar(admin, repasseId);
      await marcar(admin, repasseId, { status: "falhou", erro: msg });
      return { fase: "falhou", erro: msg, conciliados };
    }
    await marcar(admin, repasseId, { status: "incerto", erro: `CONFERIR NO ASAAS antes de repetir: ${msg}`.slice(0, 400) });
    return { fase: "falhou", erro: msg, conciliados };
  }
}

/** Resposta ao mecanismo de segurança do Asaas: aprova só o repasse que o próprio portal pediu. */
export async function responderValidacaoSaque(admin: any, pedido: PedidoDeSaque | null, config: ConfigRepasse): Promise<{ status: "APPROVED" } | { status: "REFUSED"; refuseReason: string }> {
  let repasse = null;
  const ref = pedido?.transfer?.externalReference;
  if (typeof ref === "string" && /^[0-9a-f-]{36}$/i.test(ref)) {
    const { data } = await admin.from("repasses").select("id, valor, status").eq("id", ref).maybeSingle();
    if (data) {
      const { data: linhas } = await admin.from("repasse_recebimentos").select("valor_liquido").eq("repasse_id", data.id).eq("estornado", false);
      repasse = {
        id: data.id as string,
        valor: Number(data.valor),
        status: data.status as string,
        somaDoLivro: somarValores(((linhas ?? []) as { valor_liquido: number }[]).map((l) => Number(l.valor_liquido))),
      };
    }
  }
  const d = decidirSaque(pedido, repasse, config);
  if (d.aprovar) return { status: "APPROVED" };
  console.error("[repasse] saque RECUSADO pela validação:", d.motivo, "ref=", typeof ref === "string" ? ref.slice(0, 40) : null);
  return { status: "REFUSED", refuseReason: d.motivo };
}
