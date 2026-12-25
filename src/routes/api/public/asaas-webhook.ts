import { createFileRoute } from "@tanstack/react-router";
import { extrairAutorizacao, MARCA_QR_PIX_AUTOMATICO, situacaoDoEvento } from "@/lib/pix-automatico";

export const Route = createFileRoute("/api/public/asaas-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // SaaS multi-academia: a academia vem do pagamento (o webhook não tem usuário). O corpo é lido numa CÓPIA da
        // requisição, e o tratamento de sempre roda dentro do contexto dessa academia. Sem achar dona (pagamento de
        // outro projeto da mesma conta do Asaas), segue com o contexto que a requisição já tiver.
        // O token do webhook de uma academia identifica a academia (guardamos só o hash). Token do `.env` (legado, academia
        // nº 1) cai no caminho antigo: academia pelo pagamento. Se o token é de uma academia e o pagamento é de outra, recusa.
        const { academiaDoTokenDoWebhook } = await import("@/services/integracoes.server");
        const doToken = await academiaDoTokenDoWebhook(request.headers.get("asaas-access-token"));
        let doPagamento: string | null = null;
        try {
          const visto: any = await request.clone().json();
          const { academiaDoPagamento } = await import("@/services/academia-pagamento.server");
          doPagamento = await academiaDoPagamento(visto?.payment);
        } catch {
          /* corpo inválido: o tratamento abaixo responde */
        }
        if (doToken && doPagamento && doToken !== doPagamento) {
          console.error("Webhook recusado: token de uma academia com pagamento de outra");
          return new Response("Unauthorized", { status: 401 });
        }
        const academiaId = doToken ?? doPagamento;
        if (!academiaId) {
          // Token legado do .env válido = academia nº 1 (padrão): processa no contexto dela. Sem isso, o
          // cliente escopado sem contexto lançava em toda tabela e o Asaas reenviava em 500 para sempre.
          const { segredoConfere } = await import("@/lib/facial-auth.server");
          if (segredoConfere(request.headers.get("asaas-access-token"), process.env["ASAAS_WEBHOOK_TOKEN"])) {
            const { ACADEMIA_PADRAO_ID } = await import("@/lib/academia");
            const { comAcademia } = await import("@/lib/tenant.server");
            return comAcademia(ACADEMIA_PADRAO_ID, () => tratarWebhook(request, false));
          }
          return tratarWebhook(request, false);
        }
        const { comAcademia } = await import("@/lib/tenant.server");
        return comAcademia(academiaId, () => tratarWebhook(request, doToken !== null));
      },
    },
  },
});

async function tratarWebhook(request: Request, tokenDeAcademiaConfere: boolean): Promise<Response> {
        const asaasToken = process.env["ASAAS_WEBHOOK_TOKEN"];
        const receivedToken = request.headers.get("asaas-access-token");

        // 1. Validação de segurança (token fixo do Asaas). Sem token configurado o webhook FICA FECHADO:
        // antes, token vazio liberava qualquer requisição e permitia marcar cobrança como paga por fora.
        if (!tokenDeAcademiaConfere && !asaasToken) {
          console.error("Webhook recusado: ASAAS_WEBHOOK_TOKEN não configurado");
          return new Response("Webhook not configured", { status: 503 });
        }
        const { segredoConfere } = await import("@/lib/facial-auth.server");
        if (!tokenDeAcademiaConfere && !segredoConfere(receivedToken, asaasToken)) {
          console.error("Webhook Unauthorized: Invalid Token");
          return new Response("Unauthorized", { status: 401 });
        }

        let body: any;
        try {
          body = await request.json();
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }
        if (!body || typeof body !== "object" || !body.event) {
          return new Response("Ignored", { status: 200 });
        }

        const { event, payment } = body;

        let supabaseAdmin: any;
        try {
          ({ supabaseAdmin } = await import("@/integrations/supabase/client.server"));
        } catch (err) {
          console.error("Webhook: admin client unavailable:", err);
          return new Response("Service unavailable", { status: 503 });
        }

        // 2. Registrar evento para auditoria e idempotência, com CLAIM atômico: insert em "processing" é a
        // reivindicação. Duplicado concorrente não processa junto (antes os dois baixavam o mesmo pagamento);
        // já processado ignora; falhou/pendente/claim velho (>10 min) é assumido com CAS e reprocessa.
        const eventoId = body.id ?? `${event}:${payment?.id ?? "sem-id"}`;
        body.id = eventoId;
        const { error: logErr } = await supabaseAdmin.from("payment_events").insert({
          asaas_event_id: eventoId,
          asaas_event: event,
          payload: body,
          status: "processing",
        });
        if (logErr?.code === "23505") {
          const { data: anterior } = await supabaseAdmin
            .from("payment_events")
            .select("status, received_at")
            .eq("asaas_event_id", eventoId)
            .maybeSingle();
          if (!anterior || anterior.status === "processed") return new Response("Already processed", { status: 200 });
          const velho = anterior.status !== "processing" || Date.now() - new Date(anterior.received_at ?? 0).getTime() > 10 * 60_000;
          if (!velho) return new Response("Already processing", { status: 200 });
          const { data: assumido, error: eClaim } = await supabaseAdmin
            .from("payment_events")
            .update({ status: "processing", received_at: new Date().toISOString(), payload: body })
            .eq("asaas_event_id", eventoId)
            .eq("status", anterior.status)
            .eq("received_at", anterior.received_at)
            .select("asaas_event_id");
          if (eClaim) throw eClaim;
          if (Array.isArray(assumido) && assumido.length === 0) return new Response("Already processing", { status: 200 });
        } else if (logErr) {
          console.error("Webhook log insert failed:", logErr);
        }

        // 2b. Livro-caixa do repasse: estorno/exclusão sai do livro aqui. O RECEBIMENTO é anotado depois do processamento
        // (passo 3), e só se o pagamento for do portal: a conta do Asaas é compartilhada com outros projetos.
        if (event === "PAYMENT_REFUNDED" || event === "PAYMENT_DELETED") {
          const { registrarEstorno } = await import("@/services/repasse.server");
          await registrarEstorno(supabaseAdmin, payment);
        }

        // 3. Processar eventos
        try {
          switch (event) {
            case "PAYMENT_RECEIVED":
            case "PAYMENT_CONFIRMED":
              // Sem payment.id não há o que baixar nem como reprocessar: descarta com log (processed),
              // nunca retry infinito por evento malformado.
              if (!payment?.id) { console.warn("Webhook: evento de pagamento sem payment.id descartado", event); break; }
              if (await daLista(supabaseAdmin, event, payment)) break;
              if (await daLoja(supabaseAdmin, event, payment)) break;
              if (await doGrupo(supabaseAdmin, event, payment)) break;
              if (!(await doConsorcio(supabaseAdmin, event, payment)) && !(await handlePayment(supabaseAdmin, payment))) {
                // Pagamento sem cobrança local (corrida: webhook chegou antes da cobrança ser gravada, ou PIX
                // solto): NÃO marca processed. Erro -> Asaas reenvia e a cobrança pode já existir; o aviso de
                // pagamento solto tem chave própria e não duplica.
                throw new Error(`Pagamento ${payment?.id ?? "?"} sem cobrança local; reprocessar`);
              }
              break;
            case "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED":
            case "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_REFUSED":
            case "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CANCELLED":
            case "PIX_AUTOMATIC_RECURRING_AUTHORIZATION_EXPIRED":
              await handleAutorizacao(supabaseAdmin, event, body);
              break;
            case "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED":
              // A operadora recusou depois da criação: o cartão deixa de ser usado até o aluno trocar. A cobrança segue em aberto (fatura).
              await handleCartaoRecusado(supabaseAdmin, payment);
              break;
            case "PAYMENT_OVERDUE":
              if (await daLista(supabaseAdmin, event, payment)) break;
              if (await daLoja(supabaseAdmin, event, payment)) break;
              if (await doGrupo(supabaseAdmin, event, payment)) break;
              if (!(await doConsorcio(supabaseAdmin, event, payment))) await handleOverdue(supabaseAdmin, payment);
              break;
            case "PAYMENT_DELETED":
            case "PAYMENT_REFUNDED":
              if (await daLista(supabaseAdmin, event, payment)) break;
              if (await daLoja(supabaseAdmin, event, payment)) break;
              if (await doGrupo(supabaseAdmin, event, payment)) break;
              if (!(await doConsorcio(supabaseAdmin, event, payment))) await handleCancellation(supabaseAdmin, payment, event);
              break;
          }

          // Livro-caixa do repasse (só anota; nunca derruba o webhook). O baixa-manual não entra: só status RECEIVED.
          // Pago na conta própria da academia (token dela) não passa pela plataforma, logo nunca entra no livro-caixa.
          if (event === "PAYMENT_RECEIVED" && !tokenDeAcademiaConfere && (await pagamentoDoPortal(supabaseAdmin, payment))) {
            const { registrarRecebimento } = await import("@/services/repasse.server");
            const { brtParts } = await import("@/lib/brt");
            await registrarRecebimento(supabaseAdmin, payment, brtParts(new Date()).todayISO);
          }

          // Marcar como processado
          await supabaseAdmin
            .from("payment_events")
            .update({ status: "processed", processed_at: new Date().toISOString() })
            .eq("asaas_event_id", body.id);

          return new Response("OK", { status: 200 });
        } catch (err: any) {
          console.error("Webhook Error:", err);
          await supabaseAdmin
            .from("payment_events")
            .update({ 
              status: "failed", 
              error_message: err.message,
              processed_at: new Date().toISOString()
            })
            .eq("asaas_event_id", body.id);
          
          return new Response("Error processing webhook", { status: 500 });
        }
}

/**
 * O pagamento é do portal? (loja, consórcio, PIX único ou uma cobrança de `charges`). Pagamento de outro projeto da mesma
 * conta do Asaas NUNCA entra no livro-caixa do repasse. Roda depois do processamento, quando o Pix Automático já foi vinculado.
 */
async function pagamentoDoPortal(admin: any, payment: any): Promise<boolean> {
  const ref = typeof payment?.externalReference === "string" ? payment.externalReference : "";
  if (/^(loja|consorcio|grupo|lista):/.test(ref)) return true;
  if (!payment?.id) return false;
  const { data } = await admin.from("charges").select("id").eq("asaas_payment_id", payment.id).limit(1);
  return (data ?? []).length > 0;
}

/**
 * PIX único (pagamento agrupado): um pagamento do Asaas que quita várias cobranças do mesmo pagador. Devolve `true` se era um.
 */
async function doGrupo(admin: any, event: string, payment: any): Promise<boolean> {
  const { tratarEventoDoGrupo } = await import("@/services/pagamento-agrupado.server");
  const { activateEnrollmentAfterPayment } = await import("@/services/enrollment-activation.server");
  const { AsaasClient } = await import("@/lib/payments/asaas.server");
  return tratarEventoDoGrupo(
    { admin, asaas: AsaasClient as never, ativar: (id, opcoes) => activateEnrollmentAfterPayment(id, opcoes) },
    event,
    payment,
  );
}

/**
 * Clube do Kimono: cobrança do consórcio é tratada à parte (parcelas próprias) e NÃO segue o caminho das mensalidades.
 * Devolve `true` se era do consórcio.
 */
async function doConsorcio(admin: any, event: string, payment: any): Promise<boolean> {
  const { tratarEventoDoAsaas } = await import("@/services/consorcio/financeiro.server");
  return tratarEventoDoAsaas(admin, event, payment);
}

/** Compra coletiva (lista de rashguard): referência `lista:<id>` é tratada à parte e nunca segue o caminho das mensalidades. */
async function daLista(admin: any, event: string, payment: any): Promise<boolean> {
  const { tratarEventoLista } = await import("@/services/compra-coletiva.server");
  return tratarEventoLista(admin, event, payment);
}

/** +FlowFight Shop: pedido da loja (referência `loja:<id>`) é tratado à parte e nunca segue o caminho das mensalidades. */
async function daLoja(admin: any, event: string, payment: any): Promise<boolean> {
  const { tratarEventoLoja } = await import("@/services/loja.server");
  const { youdrawDoAmbiente } = await import("@/services/youdraw.server");
  const { avisoDoDonoDoAmbiente } = await import("@/services/loja-aviso.server");
  const { avisoDoDonoComChave } = await import("@/services/avisos/chaves.server");
  return tratarEventoLoja(admin, event, payment, youdrawDoAmbiente(), avisoDoDonoComChave(admin, "loja_dono", avisoDoDonoDoAmbiente()));
}

/** Devolve false quando não achou cobrança local (o chamador pede retry ao Asaas). */
async function handlePayment(admin: any, payment: any): Promise<boolean> {
  if (!payment?.id) return false;

  const { data: charge, error: chargeErr } = await admin
    .from("charges")
    .select("id")
    .eq("asaas_payment_id", payment.id)
    .maybeSingle();

  if (chargeErr) throw chargeErr;
  let chargeId: string | null = charge?.id ?? null;
  // Pix Automático: o 1º pagamento nasce do QR Code da autorização, então a cobrança local ainda não tem o id dele.
  if (!chargeId) chargeId = await vincularPrimeiroPagamentoPixAutomatico(admin, payment);
  if (!chargeId) {
    console.warn("Webhook: no local charge for asaas payment", payment.id);
    // PIX solto (o Asaas criou a cobrança sozinho) que não ligou a nada: o dono precisa dar baixa; antes só ia para o log.
    const { avisarPagamentoSolto, candidatosDaBaixa } = await import("@/services/pagamento-solto.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { avisoDoDonoDoAmbiente } = await import("@/services/loja-aviso.server");
    const { avisoDoDonoComChave } = await import("@/services/avisos/chaves.server");
    await avisarPagamentoSolto(payment, { asaas: AsaasClient, avisar: avisoDoDonoComChave(admin, "pagamento_solto_dono", avisoDoDonoDoAmbiente()), candidatos: (v) => candidatosDaBaixa(admin, v) });
    return false;
  }

  const { activateEnrollmentAfterPayment } = await import("@/services/enrollment-activation.server");
  await activateEnrollmentAfterPayment(chargeId);
  return true;
}

/**
 * Fica só com as cobranças cujo pagador é o cliente do Asaas que pagou: pelo código do cliente ou, se o cadastro não o tem,
 * pelo CPF (ver `pagamento-solto.server.ts`). Sem cliente: nenhuma.
 */
async function doMesmoCliente<T extends { id: string }>(admin: any, cobrancas: T[], cliente: string | undefined): Promise<T[]> {
  const { cobrancasDoMesmoPagador } = await import("@/services/pagamento-solto.server");
  const { AsaasClient } = await import("@/lib/payments/asaas.server");
  return cobrancasDoMesmoPagador(admin, cobrancas, cliente, AsaasClient);
}

/**
 * Liga o pagamento recebido à cobrança de Pix Automático que ainda não tem id de pagamento. Primeiro pelo id da
 * autorização (se o Asaas o enviar no pagamento); senão, só se houver UMA cobrança pendente sem id com o mesmo valor
 * (dúvida = não vincula, e a baixa manual resolve: nunca marcar a cobrança errada como paga).
 */
async function vincularPrimeiroPagamentoPixAutomatico(admin: any, payment: any): Promise<string | null> {
  const autorizacaoId: string | undefined = payment?.pixAutomaticAuthorizationId ?? undefined;
  let consulta = admin
    .from("charges")
    .select("id, enrollments!inner(pix_automatic_authorization_id)")
    .is("asaas_payment_id", null)
    .eq("status", "pendente");
  consulta = autorizacaoId
    ? consulta.eq("enrollments.pix_automatic_authorization_id", autorizacaoId)
    : consulta.eq("amount", Number(payment.value)).not("enrollments.pix_automatic_authorization_id", "is", null);
  const { data: brutos, error } = await consulta.limit(autorizacaoId ? 2 : 50);
  if (error) throw error;
  // Sem o id da autorização, o valor sozinho não basta: o pagamento tem de ser do MESMO cliente do Asaas (aluno ou responsável).
  const data = autorizacaoId ? brutos : await doMesmoCliente(admin, brutos ?? [], payment?.customer);
  if (data && data.length === 1) {
    const { error: eUp } = await admin.from("charges").update({ asaas_payment_id: payment.id }).eq("id", data[0].id);
    if (eUp) throw eUp;
    return data[0].id as string;
  }
  if (data && data.length > 1) return null;
  return vincularTrocaParaPixAutomatico(admin, payment, autorizacaoId);
}

/**
 * Troca de forma de pagamento para Pix Automático numa matrícula que JÁ existia: o QR Code da autorização pagou a próxima
 * mensalidade em aberto, que ainda guarda o PIX comum antigo. Acha a matrícula (pela autorização; sem ela, só se UMA matrícula
 * aguardando autorização tiver mensalidade desse valor), troca o pagamento da mensalidade mais antiga e apaga o PIX antigo
 * no Asaas (para ela não poder ser paga duas vezes). Dúvida = não vincula.
 */
async function vincularTrocaParaPixAutomatico(admin: any, payment: any, autorizacaoId: string | undefined): Promise<string | null> {
  let consulta = admin
    .from("charges")
    .select("id, enrollment_id, due_date, notes, asaas_payment_id, enrollments!inner(pix_automatic_authorization_id, pix_automatic_status)")
    .in("status", ["pendente", "vencido"])
    .is("product_id", null)
    .eq("amount", Number(payment.value));
  consulta = autorizacaoId
    ? consulta.eq("enrollments.pix_automatic_authorization_id", autorizacaoId)
    : consulta.not("enrollments.pix_automatic_authorization_id", "is", null).eq("enrollments.pix_automatic_status", "aguardando");
  const { data, error } = await consulta.order("due_date", { ascending: true }).limit(60);
  if (error) throw error;
  const linhas = (autorizacaoId ? data ?? [] : await doMesmoCliente(admin, data ?? [], payment?.customer)) as { id: string; enrollment_id: string; notes: string | null; asaas_payment_id: string | null }[];
  if (!linhas.length || new Set(linhas.map((l) => l.enrollment_id)).size !== 1) return null;
  // A mensalidade marcada na troca é a certa; sem marca, a mais antiga em aberto.
  const alvo = linhas.find((l) => (l.notes ?? "").startsWith(MARCA_QR_PIX_AUTOMATICO)) ?? linhas[0]!;
  const { error: eUp } = await admin.from("charges").update({ asaas_payment_id: payment.id, payment_method: "pix" }).eq("id", alvo.id);
  if (eUp) throw eUp;
  if (alvo.asaas_payment_id && alvo.asaas_payment_id !== payment.id) {
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    await AsaasClient.deletePayment(alvo.asaas_payment_id).catch((e: unknown) => console.error("Webhook: PIX antigo não foi apagado:", alvo.asaas_payment_id, e));
  }
  return alvo.id;
}

/** Autorização de Pix Automático mudou de situação: guarda na matrícula (a geração de mensalidades usa só a ATIVA). */
async function handleAutorizacao(admin: any, evento: string, corpo: unknown) {
  const situacao = situacaoDoEvento(evento);
  const autorizacao = extrairAutorizacao(corpo);
  if (!situacao || !autorizacao?.id) {
    console.warn("Webhook: evento de autorização sem id", evento);
    return;
  }
  const { error } = await admin
    .from("enrollments")
    .update({ pix_automatic_status: situacao })
    .eq("pix_automatic_authorization_id", autorizacao.id);
  if (error) throw error;
  if (situacao === "ativa") {
    // Mensalidades futuras já criadas como PIX comum (ex.: as 12 do anual) saem para o gerador recriá-las ligadas à autorização.
    // Falha aqui não pode derrubar a ativação: elas só continuariam como PIX comum.
    try {
      const { aoAtivarPixAutomatico } = await import("@/services/forma-pagamento.server");
      const { AsaasClient } = await import("@/lib/payments/asaas.server");
      await aoAtivarPixAutomatico(admin, AsaasClient, autorizacao.id);
    } catch (e) {
      console.error("Webhook: reprogramar mensalidades do Pix Automático falhou:", e);
    }
  }
}

async function handleCartaoRecusado(admin: any, payment: any) {
  if (!payment?.id) return;
  const { data: charge } = await admin.from("charges").select("enrollment_id").eq("asaas_payment_id", payment.id).maybeSingle();
  if (!charge?.enrollment_id) return;
  const { data: matricula } = await admin.from("enrollments").select("cartao_id").eq("id", charge.enrollment_id).maybeSingle();
  if (!matricula?.cartao_id) return;
  await admin.from("cartoes_salvos").update({ status: "recusado", motivo_recusa: "Recusado pela operadora" }).eq("id", matricula.cartao_id);
}

async function handleOverdue(admin: any, payment: any) {
  if (!payment?.id) return;
  const { data: charge } = await admin
    .from("charges")
    .select("id, student_id")
    .eq("asaas_payment_id", payment.id)
    .maybeSingle();

  if (!charge) return;

  // Mesma regra da conciliação horária (marca vencida, ajusta o aluno, avisa).
  const { registrarAtrasoDaCobranca } = await import("@/services/atraso-cobranca.server");
  await registrarAtrasoDaCobranca(admin, charge);
}

/**
 * Cobrança apagada ou estornada no Asaas. Só CANCELA o que ainda está em aberto: uma mensalidade já paga (ex.: quitada pelo
 * PIX único, que apaga o PIX individual dela) nunca volta a "cancelado". Estorno de cobrança paga vira "estornado".
 */
async function handleCancellation(admin: any, payment: any, evento: string) {
  if (!payment?.id) return;
  const { data: charge } = await admin
    .from("charges")
    .select("id, student_id, status")
    .eq("asaas_payment_id", payment.id)
    .maybeSingle();

  if (!charge) return;

  if (charge.status === "pago") {
    if (evento !== "PAYMENT_REFUNDED") return; // PIX apagado depois de pago (ex.: PIX único): a cobrança continua paga.
    const { error } = await admin.from("charges").update({ status: "estornado" }).eq("id", charge.id).eq("status", "pago");
    if (error) throw error;
    // Afiliados: estorno da cobrança que gerou a comissão cancela (ou, se já foi paga, marca para revisar). Nunca falha o webhook.
    const { cancelarComissaoSemFalhar } = await import("@/services/afiliados.server");
    await cancelarComissaoSemFalhar(admin, charge.id);
  } else if (charge.status === "pendente" || charge.status === "vencido") {
    const { error } = await admin.from("charges").update({ status: "cancelado" }).eq("id", charge.id).in("status", ["pendente", "vencido"]);
    if (error) throw error;
  } else {
    return; // já cancelada ou estornada
  }

  if (charge.student_id) {
    // Matrícula travada: o aluno fica inativo de propósito; o cancelamento das cobranças não pode mudar isso.
    const { data: travada } = await admin
      .from("matricula_travas")
      .select("id")
      .eq("student_id", charge.student_id)
      .is("destravada_em", null)
      .limit(1);
    if (travada && travada.length > 0) return;

    const { getStudentFinancialHealth } = await import("@/services/financial-motor.server");
    const health = await getStudentFinancialHealth(charge.student_id);
    
    const newStatus = health.is_regular ? "ativo" : (health.status_summary === "blocked" ? "inativo" : "inadimplente");
    await admin.from("students").update({ status: newStatus }).eq("id", charge.student_id);
  }
}
