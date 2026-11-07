import type { SupabaseClient } from "@supabase/supabase-js";
import {
  dataBR,
  valorParaAviso,
  validarCobrancaEmMassa,
  type StatusCobrancaAluno,
} from "@/lib/produtos/lote";
import { lerEmLotes } from "@/lib/produtos/lista";
import { normalizeName } from "@/lib/name-utils";
import type { AsaasClient } from "@/lib/payments/asaas.server";
import { enfileirarAvisoAoAluno } from "./avisos/enfileirar.server";

/**
 * Cobrança de um produto (ex.: "Graduação 2026") para vários alunos de uma vez.
 *
 * Cada aluno é tratado em sequência e isolado: a falha de um (Asaas fora do ar, CPF ruim, erro de gravação) nunca
 * para os outros; o resultado diz, por aluno, o que aconteceu. Erros do LOTE (produto inexistente/inativo, seleção
 * ou vencimento inválidos, leitura que falhou) são lançados antes de qualquer cobrança.
 *
 * A cobrança fica ligada à matrícula `ativa` (origem `produto`): entra na régua de cobrança e na inadimplência como
 * qualquer outra.
 *
 * Ordem por aluno (nunca deixa pagamento ativo no Asaas sem linha local):
 *   1. RESERVA a linha em `charges` (sem id do Asaas). O índice único `(product_id, student_id)` faz de dois
 *      administradores/duplo clique um só: quem perde (23505) recebe `ja_cobrado` e o Asaas nem é chamado.
 *   2. Cria cliente e pagamento no Asaas com `externalReference` = id da linha.
 *   3. Atualiza a linha com os dados do pagamento.
 *   4. Só então avisa o aluno.
 * Falhas desfazem o que foi feito: Asaas falhou, apaga a reserva; a atualização falhou, cancela o pagamento no Asaas
 * e apaga a reserva. Se um desfazer também falha, o resultado é `erro` com os ids (conferência manual): nunca escondido.
 */

type Asaas = Pick<typeof AsaasClient, "getOrCreateCustomer" | "createPayment" | "deletePayment">;

export interface CobrarEmMassaDeps {
  supabase: SupabaseClient;
  asaas: Asaas;
  productId: string;
  studentIds: string[];
  /** Vencimento `AAAA-MM-DD`. */
  dueDate: string;
  /** Usuário (auth) que pediu a cobrança; vai em `charges.created_by`. */
  criadoPor: string;
  agora?: Date | undefined;
}

export interface ResultadoAluno {
  studentId: string;
  nome: string;
  status: StatusCobrancaAluno;
  chargeId?: string;
  erro?: string;
}

interface Pagador {
  full_name: string;
  cpf: string | null;
  email: string | null;
  phone: string | null;
}

interface VinculoResponsavel {
  id: string;
  created_at: string;
  is_payer: boolean;
  guardians: Pagador | null;
}

interface AlunoCobravel extends Pagador {
  id: string;
  is_minor: boolean;
  guardian_students: VinculoResponsavel[] | null;
}

const soDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

const mensagem = (e: unknown) =>
  e instanceof Error
    ? e.message
    : typeof e === "object" && e && "message" in e
      ? String((e as { message: unknown }).message)
      : String(e);

const codigoDoErro = (e: unknown) =>
  typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : undefined;

const foiTempoEsgotado = (e: unknown) =>
  e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");

/**
 * Maior: o próprio aluno. Menor: o responsável marcado como pagador. `is_payer` tem padrão verdadeiro, então pode haver
 * mais de um: vale o vínculo mais antigo (`created_at`, depois `id`), para a escolha ser sempre a mesma.
 */
function escolherPagador(aluno: AlunoCobravel): Pagador | null {
  if (!aluno.is_minor) return aluno;
  const pagadores = (aluno.guardian_students ?? [])
    .filter((gs) => gs.is_payer && gs.guardians)
    .sort((a, b) =>
      a.created_at < b.created_at
        ? -1
        : a.created_at > b.created_at
          ? 1
          : a.id < b.id
            ? -1
            : a.id > b.id
              ? 1
              : 0,
    );
  return pagadores[0]?.guardians ?? null;
}

export async function cobrarProdutoEmMassa(
  deps: CobrarEmMassaDeps,
): Promise<{ resultados: ResultadoAluno[] }> {
  const { supabase, asaas } = deps;
  const agora = deps.agora ?? new Date();
  const ids = [...new Set(deps.studentIds)];

  const validacao = validarCobrancaEmMassa({
    quantidade: ids.length,
    vencimento: deps.dueDate,
    agora,
  });
  if (!validacao.ok) throw new Error(validacao.mensagem);

  const { data: produto, error: erroProduto } = await supabase
    .from("products")
    .select("id, name, amount, active")
    .eq("id", deps.productId)
    .maybeSingle();
  if (erroProduto) throw erroProduto;
  if (!produto) throw new Error("Produto não encontrado.");
  if (!produto.active) throw new Error("Produto inativo: reative-o para cobrar.");
  const valor = Number(produto.amount);
  const nomeProduto = String(produto.name);

  // Leituras do lote todo (em vez de três por aluno), em lotes de ids para a URL não estourar;
  // a decisão por aluno é feita em memória.
  const alunosBrutos = await lerEmLotes<AlunoCobravel>(
    ids,
    (lote) =>
      supabase
        .from("students")
        .select(
          "id, full_name, cpf, email, phone, is_minor, guardian_students(id, created_at, is_payer, guardians(full_name, cpf, email, phone))",
        )
        .in("id", lote) as unknown as PromiseLike<{ data: AlunoCobravel[] | null; error: unknown }>,
  );
  const alunos = new Map(alunosBrutos.map((a) => [a.id, a]));

  const matriculas = await lerEmLotes<{ id: string; student_id: string }>(ids, (lote) =>
    supabase
      .from("enrollments")
      .select("id, student_id")
      .in("student_id", lote)
      .eq("status", "ativa"),
  );
  const matriculaDoAluno = new Map<string, string>();
  for (const m of matriculas) {
    if (!matriculaDoAluno.has(m.student_id)) matriculaDoAluno.set(m.student_id, m.id);
  }

  const existentes = await lerEmLotes<{ student_id: string }>(ids, (lote) =>
    supabase
      .from("charges")
      .select("student_id")
      .eq("product_id", deps.productId)
      .in("student_id", lote)
      .neq("status", "cancelado"),
  );
  const jaCobrados = new Set(existentes.map((c) => c.student_id));

  const resultados: ResultadoAluno[] = [];

  for (const studentId of ids) {
    const aluno = alunos.get(studentId);
    const nome = aluno?.full_name ?? studentId;
    const registrar = (r: Omit<ResultadoAluno, "studentId" | "nome">) =>
      resultados.push({ studentId, nome, ...r });

    try {
      if (!aluno) {
        registrar({ status: "erro", erro: "Aluno não encontrado." });
        continue;
      }
      const matriculaId = matriculaDoAluno.get(studentId);
      if (!matriculaId) {
        registrar({ status: "sem_matricula_ativa" });
        continue;
      }
      if (jaCobrados.has(studentId)) {
        registrar({ status: "ja_cobrado" });
        continue;
      }

      const pagador = escolherPagador(aluno);
      if (!pagador) {
        registrar({ status: "sem_cpf", erro: "Aluno menor sem responsável pagador cadastrado." });
        continue;
      }
      const cpf = soDigitos(pagador.cpf);
      if (cpf.length !== 11) {
        registrar({ status: "sem_cpf", erro: `CPF ausente ou incompleto (${pagador.full_name}).` });
        continue;
      }

      // 1. Reserva a linha local (trava o índice único antes de qualquer chamada ao Asaas).
      const { data: reserva, error: erroReserva } = await supabase
        .from("charges")
        .insert({
          student_id: studentId,
          enrollment_id: matriculaId,
          amount: valor,
          due_date: deps.dueDate,
          status: "pendente",
          origin: "produto",
          product_id: deps.productId,
          description: nomeProduto,
          created_by: deps.criadoPor,
        })
        .select("id")
        .single();
      if (erroReserva || !reserva) {
        if (codigoDoErro(erroReserva) === "23505") {
          // Outro administrador (ou um duplo clique) cobrou este aluno um instante antes.
          registrar({ status: "ja_cobrado" });
        } else {
          console.error(`[cobranca-avulsa] reserva falhou para o aluno ${studentId}:`, erroReserva);
          registrar({
            status: "erro",
            erro: `Não foi possível reservar a cobrança (${mensagem(erroReserva)}). Nada foi criado no Asaas.`,
          });
        }
        continue;
      }
      const chargeId = String(reserva.id);

      // 2. Cliente e pagamento no Asaas, ligados à linha por externalReference.
      let pagamento: Awaited<ReturnType<Asaas["createPayment"]>>;
      try {
        const cliente = await asaas.getOrCreateCustomer({
          name: normalizeName(pagador.full_name),
          cpfCnpj: cpf,
          email: pagador.email || undefined,
          mobilePhone: soDigitos(pagador.phone) || undefined,
        });
        pagamento = await asaas.createPayment({
          customer: cliente.id,
          billingType: "PIX",
          value: valor,
          dueDate: deps.dueDate,
          description: nomeProduto,
          externalReference: chargeId,
        });
      } catch (e) {
        console.error(`[cobranca-avulsa] Asaas falhou para o aluno ${studentId}:`, e);
        const { error: erroApagar } = await supabase.from("charges").delete().eq("id", chargeId);
        let texto = mensagem(e);
        if (foiTempoEsgotado(e)) {
          texto += ` O Asaas pode ter criado o pagamento mesmo assim: procure no Asaas a referência externa ${chargeId}.`;
        }
        if (erroApagar) {
          console.error(`[cobranca-avulsa] reserva ${chargeId} não foi apagada:`, erroApagar);
          texto += ` Sobrou a cobrança local ${chargeId} sem pagamento no Asaas: apague-a manualmente.`;
        }
        registrar({ status: "erro", erro: texto });
        continue;
      }

      // 3. Grava na linha os dados do pagamento.
      const { error: erroAtualizar } = await supabase
        .from("charges")
        .update({
          asaas_payment_id: pagamento.id,
          invoice_url: pagamento.invoiceUrl ?? null,
          pix_qr_code: pagamento.pixQrCode ?? null,
          pix_copy_paste: pagamento.pixCopyPaste ?? null,
          payment_method: "pix",
        })
        .eq("id", chargeId);
      if (erroAtualizar) {
        console.error(
          `[cobranca-avulsa] pagamento ${pagamento.id} criado no Asaas, mas a cobrança ${chargeId} não foi atualizada:`,
          erroAtualizar,
        );
        try {
          await asaas.deletePayment(pagamento.id);
        } catch (e) {
          console.error(
            `[cobranca-avulsa] pagamento ${pagamento.id} não foi cancelado no Asaas:`,
            e,
          );
          registrar({
            status: "erro",
            erro: `Pagamento ${pagamento.id} criado no Asaas, mas a cobrança local ${chargeId} não foi atualizada (${mensagem(erroAtualizar)}) e o cancelamento no Asaas falhou (${mensagem(e)}). Confira manualmente no Asaas e no sistema.`,
          });
          continue;
        }
        const { error: erroApagar } = await supabase.from("charges").delete().eq("id", chargeId);
        if (erroApagar) {
          console.error(`[cobranca-avulsa] reserva ${chargeId} não foi apagada:`, erroApagar);
          registrar({
            status: "erro",
            erro: `Não foi possível gravar o pagamento (${mensagem(erroAtualizar)}); ele foi cancelado no Asaas, mas sobrou a cobrança local ${chargeId} sem pagamento: apague-a manualmente.`,
          });
        } else {
          registrar({
            status: "erro",
            erro: `Não foi possível gravar o pagamento (${mensagem(erroAtualizar)}); a cobrança foi desfeita no Asaas. Tente de novo.`,
          });
        }
        continue;
      }

      // 4. Avisa o aluno (falha do aviso nunca desfaz a cobrança).
      try {
        await enfileirarAvisoAoAluno({
          supabase,
          studentId,
          tipo: "cobranca_avulsa",
          evento: chargeId,
          chargeId,
          variaveis: {
            produto: nomeProduto,
            valor: valorParaAviso(valor),
            data_vencimento: dataBR(deps.dueDate),
            link_regularizacao: pagamento.invoiceUrl ?? "",
          },
          agora,
        });
      } catch (e) {
        console.error(
          `[cobranca-avulsa] cobrança ${chargeId} gravada, mas o aviso ao aluno ${studentId} falhou:`,
          e,
        );
      }

      registrar({ status: "cobrado", chargeId });
    } catch (e) {
      console.error(`[cobranca-avulsa] falha ao cobrar o aluno ${studentId}:`, e);
      registrar({ status: "erro", erro: mensagem(e) });
    }
  }

  return { resultados };
}
