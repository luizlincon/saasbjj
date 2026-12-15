import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PREFIXO_TAXA_MATRICULA, planoDeEntrada, valorPrimeiraCobranca } from "@/lib/billing";
import { AsaasClient } from "@/lib/payments/asaas.server";
import { normalizeName } from "@/lib/name-utils";
import { getOrCreatePerson } from "@/lib/people-utils";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { calcularDesconto } from "@/lib/desconto-matricula";
import { camposAsaas } from "@/lib/atraso";
import { carregarRegraAtraso } from "@/services/regra-atraso.server";

const adminEnrollmentSchema = z.object({
  enrollmentType: z.enum(["adulto", "kids"]),
  student: z.object({
    full_name: z.string(),
    birth_date: z.string(),
    cpf: z.string().nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    existingPersonId: z.string().optional(),
  }),
  guardian: z.object({
    full_name: z.string(),
    cpf: z.string(),
    phone: z.string(),
    email: z.string(),
    existingPersonId: z.string().optional(),
  }).optional(),
  planId: z.string(),
  cycle: z.enum(["mensal", "semestral", "anual"]),
  dueDay: z.number().int().min(1).max(31),
  classIds: z.array(z.string()),
  paymentMethod: z.enum(["pix", "cartao_credito", "dinheiro", "debito", "transferencia"]),
  notes: z.string().optional(),
  /** Só no fluxo interno (esta rota exige administrador): matrícula sem taxa. O autocadastro público nunca recebe isto. */
  semTaxa: z.boolean().optional(),
  /** PIX/cartão: libera o aluno já (matrícula e aluno ativos) e a cobrança segue pendente até o vencimento. */
  pagarNoVencimento: z.boolean().optional(),
  /** Desconto interno na mensalidade (todas as parcelas). Recalculado aqui: o navegador só manda o modo e a quantia. */
  desconto: z.object({ modo: z.enum(["valor", "percentual"]), quantia: z.number().min(0) }).optional(),
  /** Cupom de MESES PAGOS (ex.: 6): os primeiros meses nascem pagos (R$ 0,00) e depois a cobrança volta ao normal pelo Asaas. Só aqui, nunca na matrícula pública. */
  cupomMeses: z.string().max(40).optional(),
});

export const processAdminEnrollment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => adminEnrollmentSchema.parse(data))
  .handler(async ({ data, context }) => {
    const admin: any = supabaseAdmin;
    const adminUser = (context as any).userId;

    if (!adminUser) {
      throw new Error("Não autenticado.");
    }

    // 1. Garantir que o executor seja admin
    const { data: role } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", adminUser)
      .in("role", ["admin", "admin_master"])
      // limit(1): quem acumula papéis (ex.: admin e admin_master) não pode ser barrado por erro de várias linhas.
      .limit(1)
      .maybeSingle();

    if (!role) {
      throw new Error("Não autorizado: Acesso restrito a administradores.");
    }

    // Regras de identidade (mesmas da matrícula pública): o menor nunca é a mesma pessoa do responsável, e um CPF que já
    // existe só é reaproveitado se nome e nascimento combinarem (senão a matrícula sobrescreveria o cadastro de outra pessoa).
    {
      const { apenasDigitos, mesmaPessoa, MENSAGEM_RECUSA } = await import("@/lib/identidade-cadastro.server");
      const cpfAluno = apenasDigitos(data.student.cpf);
      if (data.enrollmentType === "kids" && cpfAluno && data.guardian && cpfAluno === apenasDigitos(data.guardian.cpf)) {
        throw new Error(MENSAGEM_RECUSA.cpf_igual_ao_responsavel);
      }
      if (cpfAluno && !data.student.existingPersonId) {
        const { data: existente } = await admin.from("people").select("full_name, birth_date").eq("cpf", cpfAluno).maybeSingle();
        if (existente && !mesmaPessoa(existente, data.student)) throw new Error(MENSAGEM_RECUSA.cpf_de_outra_pessoa);
      }
    }

    // Reserva do cupom de meses pagos: se algo falhar ANTES de as parcelas existirem, a vaga volta.
    let reservaMeses: { cupomId: string; usoId: string } | null = null;

    try {
      // Cupom de meses pagos: confere tudo ANTES de criar qualquer cadastro.
      let promoMeses: { cupomId: string; codigo: string; meses: number; cpf: string } | null = null;
      if (data.cupomMeses?.trim()) {
        if (data.cycle !== "mensal") throw new Error("O cupom de meses pagos só vale em matrícula mensal.");
        const cpfPagador = ((data.enrollmentType === "kids" ? data.guardian?.cpf : data.student.cpf) ?? "").replace(/\D/g, "");
        const { consultarCupomMeses } = await import("@/services/cupom.server");
        const { brtParts: partesBrt } = await import("@/lib/brt");
        const c = await consultarCupomMeses(admin, { codigo: data.cupomMeses, hoje: partesBrt(new Date()).todayISO, cpf: cpfPagador });
        if (!c.ok) throw new Error(c.erro);
        promoMeses = { cupomId: c.cupomId, codigo: c.codigo, meses: c.meses, cpf: cpfPagador };
      }

      // 2. Resolver Identidades (Pessoas)
      let studentPersonId = data.student.existingPersonId;
      if (!studentPersonId) {
        studentPersonId = await getOrCreatePerson({
          full_name: data.student.full_name,
          cpf: data.student.cpf,
          birth_date: data.student.birth_date,
          email: data.student.email,
          phone: data.student.phone,
        }, admin);
      }

      let guardianPersonId = data.guardian?.existingPersonId;
      if (data.enrollmentType === "kids" && data.guardian && !guardianPersonId) {
        guardianPersonId = await getOrCreatePerson({
          full_name: data.guardian.full_name,
          cpf: data.guardian.cpf,
          email: data.guardian.email,
          phone: data.guardian.phone,
        }, admin);
      }

      // 3. Criar/Vincular Aluno e Responsável
      let studentId: string;
      const { data: existingStudent } = await admin
        .from("students")
        .select("id")
        .eq("people_id", studentPersonId)
        .maybeSingle();

      if (existingStudent) {
        studentId = existingStudent.id;
        // Atualizar dados básicos
        await admin.from("students").update({
          full_name: normalizeName(data.student.full_name),
          birth_date: data.student.birth_date,
          phone: data.student.phone,
          email: data.student.email,
        }).eq("id", studentId);
      } else {
        const { data: newStudent, error: sErr } = await admin
          .from("students")
          .insert({
            people_id: studentPersonId,
            full_name: normalizeName(data.student.full_name),
            birth_date: data.student.birth_date,
            cpf: data.student.cpf?.replace(/\D/g, ""),
            phone: data.student.phone,
            email: data.student.email,
            status: "inativo",
            is_minor: data.enrollmentType === "kids",
          })
          .select("id")
          .single();
        if (sErr) throw sErr;
        studentId = newStudent.id;
      }

      let guardianId: string | null = null;
      if (data.enrollmentType === "kids" && guardianPersonId) {
        const { data: existingGuardian } = await admin
          .from("guardians")
          .select("id")
          .eq("people_id", guardianPersonId)
          .maybeSingle();

        if (existingGuardian) {
          guardianId = existingGuardian.id;
        } else if (data.guardian) {
          const { data: newGuardian, error: gErr } = await admin
            .from("guardians")
            .insert({
              people_id: guardianPersonId,
              full_name: normalizeName(data.guardian.full_name),
              cpf: data.guardian.cpf.replace(/\D/g, ""),
              phone: data.guardian.phone,
              email: data.guardian.email,
            })
            .select("id")
            .single();
          if (gErr) throw gErr;
          guardianId = newGuardian.id;
        }

        if (guardianId) {
          await admin.from("guardian_students").upsert({
            guardian_id: guardianId,
            student_id: studentId,
            is_payer: true,
          }, { onConflict: "guardian_id, student_id" });
        }
      }

      // Envio repetido (clique duplo, botão ainda visível após gerar o PIX): se este aluno acabou de ganhar uma matrícula
      // igual (mesmo plano e ciclo, últimos 2 min), devolve a que já existe em vez de criar outra matrícula e outra cobrança.
      {
        const desde = new Date(Date.now() - 2 * 60 * 1000).toISOString();
        const { data: recente } = await admin
          .from("enrollments")
          .select("id, status")
          .eq("student_id", studentId)
          .eq("plan_id", data.planId)
          .eq("cycle", data.cycle)
          .in("status", ["pendente", "ativa"])
          .gte("created_at", desde)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (recente) {
          const { data: cobranca } = await admin
            .from("charges")
            .select("id, pix_qr_code, pix_copy_paste, invoice_url")
            .eq("enrollment_id", recente.id)
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle();
          if (cobranca) {
            return {
              success: true,
              studentId,
              enrollmentId: recente.id,
              chargeId: cobranca.id,
              status: recente.status === "ativa" ? "ativa" : "pendente",
              pixQrCode: cobranca.pix_qr_code,
              pixCopyPaste: cobranca.pix_copy_paste,
              invoiceUrl: cobranca.invoice_url,
            };
          }
        }
      }

      // 4. Buscar Plano e Preço (Servidor é a autoridade)
      const { data: planPrice } = await admin
        .from("plan_prices")
        .select("monthly_amount")
        .eq("plan_id", data.planId)
        .eq("cycle", data.cycle)
        .single();

      if (!planPrice) throw new Error("Preço do plano não encontrado para o ciclo selecionado.");

      // Taxa única: dia que já passou neste mês → a 1ª cobrança é a taxa (hoje) e a mensalidade vem no mês seguinte.
      const { brtParts } = await import("@/lib/brt");
      const entradaPadrao = planoDeEntrada(data.dueDay, brtParts(new Date()).todayISO);
      // Sem taxa: a 1ª cobrança é sempre a mensalidade, no próximo vencimento do dia escolhido.
      // Cupom de meses pagos nunca cobra taxa de matrícula (a promoção cobre tudo até o mês em que o Asaas assume).
      const entrada = data.semTaxa || promoMeses
        ? { ...entradaPadrao, soTaxa: false, taxa: 0, vencimentoCobranca: entradaPadrao.vencimentoMensalidade }
        : entradaPadrao;
      const firstDue = entrada.vencimentoMensalidade;
      const signupFee = entrada.taxa;
      // Desconto interno: vale para a 1ª mensalidade e para as seguintes (`monthly_amount` = valor cobrado; `desconto_mensal` = o abatido).
      let mensalidade = Number(planPrice.monthly_amount);
      let descontoMensal = 0;
      if (data.desconto && data.desconto.quantia > 0) {
        const calc = calcularDesconto({ mensalAtual: mensalidade, descontoAtual: 0, modo: data.desconto.modo, quantia: data.desconto.quantia });
        if (!calc.ok) throw new Error(calc.motivo);
        mensalidade = calc.novoMensal;
        descontoMensal = calc.desconto;
      }
      const totalInitial = valorPrimeiraCobranca(mensalidade, 0, entrada);

      // 5. Criar Matrícula
      const { data: enrollment, error: eErr } = await admin
        .from("enrollments")
        .insert({
          student_id: studentId,
          payer_guardian_id: guardianId,
          plan_id: data.planId,
          cycle: data.cycle,
          due_day: data.dueDay,
          status: "pendente",
          signup_fee: signupFee,
          monthly_amount: mensalidade,
          payment_method: data.paymentMethod,
          first_due_date: firstDue,
        })
        .select("id")
        .single();
      if (eErr) throw eErr;
      // O gatilho de preço (BEFORE INSERT) sobrescreve taxa e 1º vencimento; reaplica os valores da regra (inclui "sem taxa").
      await admin.from("enrollments").update({ signup_fee: signupFee, first_due_date: firstDue, due_day: data.dueDay, monthly_amount: mensalidade }).eq("id", enrollment.id);
      if (descontoMensal > 0) {
        const { error: dErr } = await admin
          .from("enrollments")
          .update({ desconto_mensal: descontoMensal, desconto_por: adminUser, desconto_em: new Date().toISOString(), desconto_motivo: "Desconto na matrícula" })
          .eq("id", enrollment.id);
        if (dErr) throw dErr;
      }

      // Vincular turmas
      if (data.classIds.length > 0) {
        const { error: cErr } = await admin.from("class_enrollments").insert(
          data.classIds.map((cid: string) => ({ student_id: studentId, class_id: cid }))
        );
        if (cErr) throw cErr;
      }

      // 5b. Cupom de meses pagos: as N primeiras mensalidades nascem JÁ PAGAS (R$ 0,00, num único INSERT: ou entram todas ou nenhuma) e o
      // gerador cria o mês N+1 pelo Asaas, pelo `monthly_amount` real da matrícula. Nada vai ao Asaas agora.
      if (promoMeses) {
        const { planejarMesesPagos } = await import("@/lib/cupom-meses");
        const { rotuloCompetencia } = await import("@/lib/mensalidades");
        const { reservarCupom, vincularUsoCupom } = await import("@/services/cupom.server");
        const plano = planejarMesesPagos(firstDue, data.dueDay, promoMeses.meses);
        const reserva = await reservarCupom(admin, { cupomId: promoMeses.cupomId, cpf: promoMeses.cpf, valorDesconto: 0 });
        if (!reserva.ok) throw new Error(reserva.erro);
        reservaMeses = { cupomId: promoMeses.cupomId, usoId: reserva.usoId };

        const agora = new Date().toISOString();
        const nota = `Promoção ${promoMeses.codigo}: ${promoMeses.meses} meses pagos. A cobrança pelo Asaas começa em ${plano.primeiraCobrancaAsaas.split("-").reverse().join("/")}.${data.notes ? ` ${data.notes}` : ""}`;
        const { data: parcelas, error: pErr } = await admin
          .from("charges")
          .insert(
            plano.vencimentos.map((due, i) => ({
              student_id: studentId,
              enrollment_id: enrollment.id,
              amount: 0,
              // A 1ª fica pendente e é paga pela ativação (boas-vindas, aviso ao dono, vínculo do lead); as demais já nascem pagas.
              paid_amount: i === 0 ? null : 0,
              paid_at: i === 0 ? null : agora,
              due_date: due,
              status: i === 0 ? "pendente" : "pago",
              payment_method: data.paymentMethod,
              description: `Mensalidade ${rotuloCompetencia(due)} - Promoção ${promoMeses.codigo} (${i + 1}/${promoMeses.meses})`,
              origin: "admin",
              created_by: adminUser,
              notes: nota,
              payment_log: { promocao_meses_pagos: true, cupom: promoMeses.codigo, parcela: i + 1, de: promoMeses.meses },
            })),
          )
          .select("id, due_date");
        if (pErr) throw pErr;
        const primeira = [...((parcelas ?? []) as Array<{ id: string; due_date: string }>)].sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
        if (!primeira) throw new Error("As parcelas do cupom não foram gravadas.");
        // Daqui em diante as parcelas existem: a reserva do cupom fica (não é devolvida num erro posterior).
        reservaMeses = null;
        await vincularUsoCupom(admin, reserva.usoId, enrollment.id).catch((e) => console.error("[cupom-meses] não liguei o uso à matrícula:", e));
        try {
          const { activateEnrollmentAfterPayment } = await import("./enrollment-activation.server");
          await activateEnrollmentAfterPayment(primeira.id);
        } catch (e) {
          console.error("[cupom-meses] parcelas criadas, mas a ativação falhou:", e);
          return {
            success: false,
            error: "As parcelas do cupom foram criadas, mas não consegui ativar o aluno. Não refaça a matrícula: abra a ficha do aluno.",
          };
        }
        return {
          success: true,
          studentId,
          enrollmentId: enrollment.id,
          chargeId: primeira.id,
          status: "ativa",
          cupomMeses: { meses: promoMeses.meses, primeiraCobrancaAsaas: plano.primeiraCobrancaAsaas },
        };
      }

      // 6. Criar Cobrança
      const chargeData: any = {
        student_id: studentId,
        enrollment_id: enrollment.id,
        amount: totalInitial,
        due_date: entrada.vencimentoCobranca,
        status: "pendente",
        payment_method: data.paymentMethod,
        description: entrada.soTaxa
          ? `${PREFIXO_TAXA_MATRICULA} - Matrícula Administrativa (1ª mensalidade em ${firstDue.split("-").reverse().join("/")})`
          : `Matrícula Administrativa - ${data.enrollmentType === "adulto" ? "Adulto" : "Kids"}`,
        origin: "admin",
        created_by: adminUser,
        notes: data.notes,
      };

      const { data: charge, error: cErr } = await admin
        .from("charges")
        .insert(chargeData)
        .select("id")
        .single();
      if (cErr) throw cErr;

      // 7. Processar Pagamento
      const isManual = ["dinheiro", "debito", "transferencia"].includes(data.paymentMethod);

      if (isManual) {
        // Ativação imediata para pagamentos presenciais
        const { activateEnrollmentAfterPayment } = await import("./enrollment-activation.server");
        await activateEnrollmentAfterPayment(charge.id);
        return { success: true, studentId, enrollmentId: enrollment.id, chargeId: charge.id, status: "ativa" };
      } else {
        // Integração Asaas para PIX/Cartão
        const asaas = AsaasClient;
        
        // Determinar dados para o customer Asaas
        const customerSource = data.guardian || data.student;
        const asaasCustomer = await asaas.getOrCreateCustomer({
          name: normalizeName(customerSource.full_name),
          cpfCnpj: (customerSource.cpf ?? "").replace(/\D/g, ""),
          email: customerSource.email || undefined,
          mobilePhone: customerSource.phone?.replace(/\D/g, "") || undefined,
        });

        const asaasPayment = await asaas.createPayment({
          customer: asaasCustomer.id,
          billingType: data.paymentMethod === "pix" ? "PIX" : "CREDIT_CARD",
          value: totalInitial,
          dueDate: entrada.vencimentoCobranca,
          description: chargeData.description,
          externalReference: charge.id,
          ...camposAsaas(await carregarRegraAtraso(admin)),
        });

        await admin.from("charges").update({
          asaas_payment_id: asaasPayment.id,
          pix_qr_code: asaasPayment.pixQrCode,
          pix_copy_paste: asaasPayment.pixCopyPaste,
          invoice_url: asaasPayment.invoiceUrl,
        }).eq("id", charge.id);

        // Paga só no vencimento: libera o aluno agora. A cobrança continua pendente (a régua e a inadimplência seguem normais)
        // e o pagamento depois ainda dispara boas-vindas etc., que dependem da cobrança virar "paga", não da matrícula.
        let liberado = false;
        if (data.pagarNoVencimento) {
          const { error: lErr } = await admin.from("enrollments").update({ status: "ativa" }).eq("id", enrollment.id);
          if (!lErr) {
            await admin.from("students").update({ status: "ativo" }).eq("id", studentId);
            liberado = true;
          } else {
            console.error("[matricula-admin] não consegui liberar o aluno antes do pagamento:", lErr.message);
          }
        }

        return {
          success: true,
          studentId,
          enrollmentId: enrollment.id,
          chargeId: charge.id,
          status: liberado ? "ativa" : "pendente",
          pixQrCode: asaasPayment.pixQrCode,
          pixCopyPaste: asaasPayment.pixCopyPaste,
          invoiceUrl: asaasPayment.invoiceUrl
        };
      }

    } catch (err: any) {
      if (reservaMeses) {
        const { liberarCupom } = await import("@/services/cupom.server");
        await liberarCupom(admin, reservaMeses).catch((e) => console.error("[cupom-meses] não devolvi o cupom:", e));
      }
      console.error("Erro na matrícula administrativa:", err);
      return { success: false, error: err.message };
    }
  });
