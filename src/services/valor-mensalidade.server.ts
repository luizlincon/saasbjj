import type { SupabaseClient } from "@supabase/supabase-js";
import { PREFIXO_TAXA_MATRICULA } from "@/lib/billing";
import { planejarMudancaDeValor, registroDeValor, ValorMensalidadeError, type EscopoValor, type MensalidadeParaValor } from "@/lib/valor-mensalidade";

/**
 * Mudança do valor da mensalidade (só super admin). As regras estão em `lib/valor-mensalidade.ts`; aqui só a ORDEM das gravações e o
 * que pode falhar no meio.
 *
 * Ordem segura, no mesmo espírito do vencimento:
 *  1) tudo é conferido ANTES de gravar (matrícula ativa, sem Pix Automático, valor válido, plano de mudança);
 *  2) a mensalidade escolhida vai primeiro: se falhar, NADA mudou e o erro sobe;
 *  3) depois o valor da matrícula (o que o gerador usa nas mensalidades que ainda não existem), com trava no valor lido;
 *  4) depois as futuras já criadas, uma a uma (falha de uma não desfaz as outras: volta em `falhas`).
 * Cada cobrança vai primeiro ao banco (condicionada a continuar em aberto E com o valor que foi lido) e só então ao Asaas. Se o Asaas
 * recusar (e o valor não tiver sido aplicado lá), o banco volta ao que era. Se o banco não puder voltar, o aviso de divergência sobe
 * com o id da cobrança. Repetir o mesmo pedido é seguro: o que já está no valor novo é ignorado.
 */

export interface DepsValor {
  supabase: SupabaseClient;
  asaas: {
    updatePayment: (id: string, d: { value: number }) => Promise<unknown>;
    /** Confere o valor real no Asaas quando a mudança dá erro (pode ter sido aplicada mesmo assim: tempo esgotado). */
    buscarPagamento?: (id: string) => Promise<{ value?: number | null }>;
    /** Atualiza o QR Code guardado (o valor do PIX mudou). Melhor esforço. */
    getPixQrCode?: (id: string) => Promise<{ payload?: string | null; encodedImage?: string | null }>;
  };
  /** Hoje em Brasília, `YYYY-MM-DD`. */
  hoje: string;
}

export interface PedidoValor {
  enrollmentId: string;
  /** Mensalidade de referência ("a atual"). Sem ela, vale a primeira em aberto da matrícula (ou só o valor da matrícula, se não houver). */
  chargeId?: string | null | undefined;
  novoValor: number;
  escopo: EscopoValor;
  motivo: string;
  usuarioId: string;
}

export interface ResultadoValor {
  alteradas: number;
  valorAntigo: number;
  valorNovo: number;
  matriculaAtualizada: boolean;
  puladas: { due_date: string; motivo: string }[];
  /** Falhas no meio do caminho (Asaas ou banco). A primeira falha da mensalidade escolhida lança em vez de entrar aqui. */
  falhas: string[];
}

type Linha = Record<string, any>;
const ABERTAS = ["pendente", "vencido"];
const colunaAusente = (e: unknown) => (e as { code?: string } | null)?.code === "42703";
const MIN_MOTIVO = 5;

export async function alterarValorDaMensalidade(p: PedidoValor, deps: DepsValor): Promise<ResultadoValor> {
  const { supabase, asaas, hoje } = deps;
  const motivo = p.motivo.trim();
  if (motivo.length < MIN_MOTIVO) throw new ValorMensalidadeError("Explique o motivo da mudança (pelo menos 5 letras): fica no histórico financeiro.");

  const { data: matricula, error: eM } = await supabase
    .from("enrollments")
    .select("id, status, monthly_amount, pix_automatic_status, pix_automatic_authorization_id")
    .eq("id", p.enrollmentId)
    .maybeSingle();
  if (eM) throw eM;
  if (!matricula) throw new ValorMensalidadeError("Matrícula não encontrada.");
  if (matricula.status !== "ativa") throw new ValorMensalidadeError("Só dá para mudar o valor de matrícula ativa.");
  if (["ativa", "aguardando"].includes(String(matricula.pix_automatic_status)) || matricula.pix_automatic_authorization_id) {
    throw new ValorMensalidadeError(
      "Esta matrícula usa Pix Automático: o limite do débito está autorizado no banco do aluno com o valor antigo. Troque a forma de pagamento antes de mudar o valor.",
    );
  }
  const valorDaMatricula = Number(matricula.monthly_amount);

  // Mensalidades da matrícula (sem produto, sem canceladas), para escolher a referência e achar as futuras.
  const { data: lista, error: eLista } = await supabase
    .from("charges")
    .select("id, due_date, status, amount, product_id, description, notes, asaas_payment_id")
    .eq("enrollment_id", p.enrollmentId)
    .is("product_id", null)
    .in("status", ABERTAS);
  if (eLista) throw eLista;
  const todas = (lista ?? []) as Linha[];

  const { data: grupos, error: eGrupo } = await supabase
    .from("pagamentos_agrupados_itens")
    .select("charge_id")
    .in("charge_id", todas.map((t) => t["id"]))
    .eq("ativo", true);
  if (eGrupo) throw eGrupo;
  const emGrupo = new Set(((grupos ?? []) as Linha[]).map((g) => String(g["charge_id"])));

  const paraPlano = (l: Linha): MensalidadeParaValor => ({
    id: String(l["id"]),
    due_date: String(l["due_date"]),
    status: String(l["status"]),
    amount: Number(l["amount"]),
    product_id: (l["product_id"] as string | null) ?? null,
    description: (l["description"] as string | null) ?? null,
    notes: (l["notes"] as string | null) ?? null,
    em_grupo: emGrupo.has(String(l["id"])),
  });
  const irmas = todas.map(paraPlano).sort((a, b) => a.due_date.localeCompare(b.due_date));

  let referencia: MensalidadeParaValor | null;
  if (p.chargeId) {
    // A escolhida tem de ser DESTA matrícula e estar em aberto: nunca se confia no id vindo do navegador.
    referencia = irmas.find((i) => i.id === p.chargeId) ?? null;
    if (!referencia) throw new ValorMensalidadeError("Esta mensalidade não é desta matrícula ou não está mais em aberto.");
  } else {
    referencia = irmas.find((i) => i.status === "pendente") ?? irmas[0] ?? null;
  }

  const plano = planejarMudancaDeValor({ cobranca: referencia, irmas, novoValor: p.novoValor, escopo: p.escopo, prefixoTaxa: PREFIXO_TAXA_MATRICULA });
  const matriculaMuda = plano.atualizaMatricula && Math.round(valorDaMatricula * 100) !== Math.round(p.novoValor * 100);
  if (plano.alvos.length === 0 && !matriculaMuda) throw new ValorMensalidadeError("Nada a mudar: as mensalidades já estão neste valor.");

  const porId = new Map(todas.map((t) => [String(t["id"]), t]));
  const falhas: string[] = [];
  let alteradas = 0;

  /** Banco PRIMEIRO, Asaas depois; se o Asaas recusar, o banco volta (valor antigo sempre pode ser regravado). */
  const mover = async (id: string, de: number, para: number) => {
    const atual = porId.get(id) as Linha;
    const asaasId = (atual["asaas_payment_id"] as string | null) ?? null;
    const notasAntes = (atual["notes"] as string | null) ?? null;
    const notas = [notasAntes, `${registroDeValor(de, para, hoje, p.usuarioId)}: ${motivo.slice(0, 80)}`].filter(Boolean).join(" | ").slice(0, 1000);
    const { data: gravadas, error: eUp } = await supabase
      .from("charges")
      .update({ amount: para, notes: notas })
      .eq("id", id)
      .in("status", ABERTAS)
      .eq("amount", de)
      .select("id");
    if (eUp) throw eUp;
    // Zero linhas: paga, cancelada ou com outro valor enquanto isto rodava. Nada mudou (e o Asaas nem foi chamado).
    if (!gravadas || gravadas.length === 0) {
      throw new ValorMensalidadeError("A cobrança mudou (paga, cancelada ou com outro valor) enquanto o valor era alterado. Nada foi alterado nela.");
    }

    if (asaasId) {
      try {
        await asaas.updatePayment(asaasId, { value: para });
      } catch (err) {
        // Tempo esgotado ou resposta perdida: o Asaas pode ter aplicado o valor. Confere antes de desfazer.
        const aplicado = await Promise.resolve(asaas.buscarPagamento?.(asaasId))
          .then((r) => r?.value != null && Math.round(Number(r.value) * 100) === Math.round(para * 100))
          .catch(() => false);
        if (!aplicado) {
          const { error: eVolta } = await supabase.from("charges").update({ amount: de, notes: notasAntes }).eq("id", id).eq("amount", para);
          if (eVolta) {
            console.error("[valor-mensalidade] DIVERGÊNCIA: banco com o valor novo e Asaas com o antigo:", id, eVolta);
            throw new ValorMensalidadeError(`Atenção: o Asaas recusou o valor e o sistema não conseguiu voltar atrás (cobrança ${id}). Confira esta mensalidade.`);
          }
          throw err;
        }
      }
      // O QR Code/copia-e-cola mudam com o valor. Melhor esforço: se falhar, a 2ª via do PIX sai certa pela fatura do Asaas.
      try {
        const qr = await asaas.getPixQrCode?.(asaasId);
        if (qr?.payload) await supabase.from("charges").update({ pix_qr_code: qr.encodedImage ?? null, pix_copy_paste: qr.payload }).eq("id", id);
      } catch (err) {
        console.error("[valor-mensalidade] QR Code não atualizado:", id, (err as Error).message?.slice(0, 120));
        falhas.push(`${atual["due_date"]}: o valor mudou, mas o QR Code guardado pode estar desatualizado (use a 2ª via)`);
      }
    }
    alteradas++;
    await registrar({ charge_id: id, valor_antigo: de, valor_novo: para });
  };

  /** Histórico financeiro (tabela da migration; sem ela, as observações da cobrança continuam como registro). */
  const registrar = async (linha: { charge_id: string | null; valor_antigo: number; valor_novo: number }) => {
    try {
      await supabase.from("mensalidade_valor_historico").insert({ enrollment_id: p.enrollmentId, escopo: p.escopo, motivo: motivo.slice(0, 200), alterado_por: p.usuarioId, ...linha });
    } catch {
      /* sem a tabela: segue */
    }
  };

  // 1) A mensalidade escolhida (se mudar). Se falhar aqui, nada mudou e o erro sobe.
  const [primeiro, ...futuras] = plano.alvos;
  const escolhidaMuda = primeiro && referencia && primeiro.id === referencia.id;
  if (escolhidaMuda) await mover(primeiro.id, primeiro.de, primeiro.para);

  // 2) Valor da matrícula (para as mensalidades que o sistema ainda vai gerar), com trava no valor lido.
  let matriculaAtualizada = false;
  if (matriculaMuda) {
    const { data: gravou, error: eMat } = await supabase
      .from("enrollments")
      .update({ monthly_amount: p.novoValor })
      .eq("id", p.enrollmentId)
      .eq("monthly_amount", valorDaMatricula)
      .select("id");
    if (eMat || !gravou || gravou.length === 0) {
      falhas.push("valor da matrícula: mudou enquanto você editava (outro ajuste, reajuste ou desconto). As próximas mensalidades NÃO usarão o valor novo; abra a ficha e repita");
    } else {
      matriculaAtualizada = true;
      // O desconto interno era sobre o valor cheio antigo: com o valor novo ele já está embutido, então zera (melhor esforço, coluna da outra migration).
      const { error: eDesc } = await supabase.from("enrollments").update({ desconto_mensal: 0, desconto_motivo: null, desconto_por: p.usuarioId, desconto_em: new Date().toISOString() }).eq("id", p.enrollmentId).gt("desconto_mensal", 0);
      if (eDesc && !colunaAusente(eDesc)) falhas.push("o desconto antigo da ficha não foi zerado (confira o campo de desconto)");
      await registrar({ charge_id: null, valor_antigo: valorDaMatricula, valor_novo: p.novoValor });
    }
  }

  // 3) Mensalidades futuras já criadas. Se a escolhida não mudava (já estava no valor), a primeira da lista é futura mesmo.
  const restantes = escolhidaMuda ? futuras : plano.alvos;
  for (const f of restantes) {
    try {
      await mover(f.id, f.de, f.para);
    } catch (err) {
      falhas.push(`${f.due_date}: ${err instanceof Error ? err.message.slice(0, 140) : "erro"}`);
    }
  }

  console.info("[valor-mensalidade] matrícula", p.enrollmentId, "->", p.novoValor, p.escopo, "alteradas", alteradas, "por", p.usuarioId);
  return {
    alteradas,
    valorAntigo: valorDaMatricula,
    valorNovo: p.novoValor,
    matriculaAtualizada,
    puladas: plano.puladas.map((x) => ({ due_date: x.due_date, motivo: x.motivo })),
    falhas,
  };
}
