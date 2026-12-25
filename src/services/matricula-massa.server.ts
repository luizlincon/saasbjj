import { normalizeName } from "@/lib/name-utils";
import { vencimentoDeDezembro, type LinhaMassa } from "@/lib/matricula-massa";
import { rotuloCompetencia } from "@/lib/mensalidades";

export interface OpcoesMassa {
  planId: string;
  cycle: "mensal" | "semestral" | "anual";
  classIds: string[];
  paymentMethod: "pix" | "dinheiro" | "debito" | "transferencia";
  /** Sem taxa de matrícula (sempre verdadeiro no cadastro em massa: a taxa nunca é cobrada aqui). */
  hojeISO: string;
  criadoPor: string;
}

export interface ResultadoLinha {
  linha: number;
  nome: string;
  ok: boolean;
  erro?: string;
  aviso?: string;
  studentId?: string;
  vencimento?: string;
}

type Asaas = {
  getOrCreateCustomer(d: { name: string; cpfCnpj: string; email?: string | undefined; mobilePhone?: string | undefined }): Promise<{ id: string }>;
  createPayment(d: Record<string, unknown>): Promise<{ id: string; pixQrCode?: string; pixCopyPaste?: string; invoiceUrl?: string }>;
};

/** Status após matrícula em massa: só quem estava inativo volta a ativo; inadimplente/suspenso NÃO é apagado. */
export function statusAposMatriculaMassa(statusAtual: string | null | undefined): "ativo" | null {
  return statusAtual === "inativo" ? "ativo" : null;
}

/** Cria um aluno completo (pessoa, aluno, responsável, matrícula, turmas e a cobrança de dezembro). Lança erro com mensagem clara. */
async function matricularUma(admin: any, l: LinhaMassa, o: OpcoesMassa, preco: number, nomePlano: string, asaas: Asaas | null): Promise<ResultadoLinha> {
  const { mesmaPessoa, MENSAGEM_RECUSA } = await import("@/lib/identidade-cadastro.server");
  const { getOrCreatePerson } = await import("@/lib/people-utils");
  const { camposAsaas } = await import("@/lib/atraso");
  const { carregarRegraAtraso } = await import("@/services/regra-atraso.server");
  const menor = !!l.responsavel;
  const resultado: ResultadoLinha = { linha: l.linha, nome: l.nome, ok: false };

  // CPF que já existe só é reaproveitado se nome e nascimento combinarem.
  if (l.cpf) {
    const { data: existente } = await admin.from("people").select("id, full_name, birth_date").eq("cpf", l.cpf).maybeSingle();
    if (existente && !mesmaPessoa(existente, { full_name: l.nome, birth_date: l.nascimento })) throw new Error(MENSAGEM_RECUSA.cpf_de_outra_pessoa);
  }

  const personId = await getOrCreatePerson({ full_name: l.nome, cpf: l.cpf || null, birth_date: l.nascimento, email: l.email || null, phone: l.telefone || null }, admin);

  const { data: aluno } = await admin.from("students").select("id, status").eq("people_id", personId).maybeSingle();
  let studentId: string;
  if (aluno) {
    studentId = aluno.id;
    // Já matriculado (pendente ou ativa): recusa, para reenviar a lista inteira nunca duplicar ninguém.
    const { data: abertas } = await admin.from("enrollments").select("id").eq("student_id", studentId).in("status", ["pendente", "ativa", "suspensa"]).limit(1);
    if (abertas && abertas.length > 0) throw new Error("Já tem matrícula (ativa, pendente ou suspensa).");
    // Aluno que volta pela lista também ocupa vaga (excluindo ele mesmo se já ocupa).
    await (await import("@/services/saas-assinatura.server")).exigirVagaDeAluno(undefined, undefined, { excluirStudentId: studentId });
  } else {
    // SaaS: limite de alunos do plano (cada linha confere de novo: a lista pode passar do limite no meio).
    await (await import("@/services/saas-assinatura.server")).exigirVagaDeAluno();
    const { data: novo, error } = await admin
      .from("students")
      .insert({ people_id: personId, full_name: normalizeName(l.nome), birth_date: l.nascimento, cpf: l.cpf || null, phone: l.telefone || null, email: l.email || null, status: "ativo", is_minor: menor })
      .select("id")
      .single();
    if (error) throw new Error(`Não consegui criar o aluno: ${error.message}`);
    studentId = novo.id;
  }
  resultado.studentId = studentId;

  let guardianId: string | null = null;
  if (l.responsavel) {
    const gPersonId = await getOrCreatePerson({ full_name: l.responsavel.nome, cpf: l.responsavel.cpf, email: l.responsavel.email || null, phone: l.responsavel.telefone }, admin);
    const { data: g } = await admin.from("guardians").select("id").eq("people_id", gPersonId).maybeSingle();
    if (g) guardianId = g.id;
    else {
      const { data: novo, error } = await admin
        .from("guardians")
        .insert({ people_id: gPersonId, full_name: normalizeName(l.responsavel.nome), cpf: l.responsavel.cpf, phone: l.responsavel.telefone, email: l.responsavel.email || null })
        .select("id")
        .single();
      if (error) throw new Error(`Não consegui criar o responsável: ${error.message}`);
      guardianId = novo.id;
    }
    await admin.from("guardian_students").upsert({ guardian_id: guardianId, student_id: studentId, is_payer: true }, { onConflict: "guardian_id, student_id" });
  }

  // Tudo em dezembro e sem taxa de matrícula: a 1ª (e única por ora) cobrança é a mensalidade no dia escolhido.
  const vencimento = vencimentoDeDezembro(l.diaVencimento, o.hojeISO);
  resultado.vencimento = vencimento;

  const { data: matricula, error: eErr } = await admin
    .from("enrollments")
    .insert({
      student_id: studentId,
      payer_guardian_id: guardianId,
      plan_id: o.planId,
      cycle: o.cycle,
      due_day: l.diaVencimento,
      status: "ativa",
      signup_fee: 0,
      monthly_amount: preco,
      payment_method: o.paymentMethod,
      first_due_date: vencimento,
    })
    .select("id")
    .single();
  if (eErr) throw new Error(`Não consegui criar a matrícula: ${eErr.message}`);

  // O gatilho `enforce_enrollment_pricing` (BEFORE INSERT) roda também para o cliente de serviço e SOBRESCREVE o que
  // gravamos: status vira `pendente` (o aluno não conseguiria dar presença: MATRICULA_INATIVA), a taxa volta a R$ 80, o
  // 1º vencimento é recalculado e o dia é limitado a 28. Reaplica os valores certos logo depois (não há gatilho de UPDATE para isso).
  const { error: aErr } = await admin
    .from("enrollments")
    .update({ status: "ativa", signup_fee: 0, first_due_date: vencimento, due_day: l.diaVencimento, monthly_amount: preco })
    .eq("id", matricula.id);
  if (aErr) {
    await admin.from("enrollments").delete().eq("id", matricula.id);
    throw new Error(`Não consegui ativar a matrícula: ${aErr.message}`);
  }

  const desfazer = async () => {
    await admin.from("charges").delete().eq("enrollment_id", matricula.id);
    await admin.from("enrollments").delete().eq("id", matricula.id);
  };

  // Aluno reaproveitado que estava INATIVO passa a ocupar vaga de verdade. Inadimplente/suspenso mantém o
  // status (a matrícula em massa não apaga dívida/suspensão). O trigger barra se o limite estourou na corrida.
  const novoStatus = aluno ? statusAposMatriculaMassa(aluno.status) : null;
  if (novoStatus) {
    const { error: eAluno } = await admin.from("students").update({ status: novoStatus }).eq("id", studentId);
    if (eAluno) {
      await desfazer();
      throw new Error(`Não consegui ativar o aluno: ${eAluno.message}`);
    }
  }

  try {
    if (o.classIds.length > 0) {
      const { data: ja } = await admin.from("class_enrollments").select("class_id").eq("student_id", studentId).in("class_id", o.classIds);
      const jaIds = new Set((ja ?? []).map((x: { class_id: string }) => x.class_id));
      const novas = o.classIds.filter((c) => !jaIds.has(c));
      if (novas.length > 0) {
        const { error } = await admin.from("class_enrollments").insert(novas.map((class_id) => ({ student_id: studentId, class_id })));
        if (error) throw new Error(`Não consegui vincular as turmas: ${error.message}`);
      }
    }

    const descricao = `Mensalidade ${rotuloCompetencia(vencimento)} - ${nomePlano}`;
    const { data: cobranca, error: cErr } = await admin
      .from("charges")
      .insert({
        student_id: studentId,
        enrollment_id: matricula.id,
        amount: preco,
        due_date: vencimento,
        status: "pendente",
        payment_method: o.paymentMethod,
        description: descricao,
        origin: "admin",
        created_by: o.criadoPor,
        notes: "Cadastro em massa (sem taxa de matrícula)",
      })
      .select("id")
      .single();
    if (cErr) throw new Error(`Não consegui criar a cobrança: ${cErr.message}`);

    if (o.paymentMethod === "pix" && asaas) {
      // A matrícula e a cobrança já existem: se o Asaas falhar, o aluno fica cadastrado e a cobrança é refeita pela ficha.
      try {
        const fonte = l.responsavel ?? { nome: l.nome, cpf: l.cpf, telefone: l.telefone, email: l.email };
        const cliente = await asaas.getOrCreateCustomer({ name: normalizeName(fonte.nome), cpfCnpj: fonte.cpf, email: fonte.email || undefined, mobilePhone: fonte.telefone || undefined });
        const pag = await asaas.createPayment({
          customer: cliente.id,
          billingType: "PIX",
          value: preco,
          dueDate: vencimento,
          description: descricao,
          externalReference: cobranca.id,
          ...camposAsaas(await carregarRegraAtraso(admin)),
        });
        await admin.from("charges").update({ asaas_payment_id: pag.id, pix_qr_code: pag.pixQrCode, pix_copy_paste: pag.pixCopyPaste, invoice_url: pag.invoiceUrl }).eq("id", cobranca.id);
      } catch (e) {
        console.error("[matricula-massa] Asaas falhou", l.linha, e);
        resultado.aviso = "Cadastrado, mas a cobrança PIX não foi criada no Asaas (refaça pela ficha do aluno).";
      }
    }
  } catch (e) {
    await desfazer();
    throw e;
  }

  // Acesso ao sistema (e-mail + senha provisória aleatória; link seguro no WhatsApp): a regra normal só cria a conta no pagamento, e
  // aqui ninguém passa pelo pagamento. Nunca falha o cadastro: o resultado traz o motivo e dá para gerar depois.
  try {
    const { provisionAccessForStudent } = await import("@/lib/account-provisioning.server");
    const acesso = await provisionAccessForStudent(studentId);
    if (!["criado", "existente"].includes(acesso.status)) {
      const motivo: Record<string, string> = { sem_email: "sem e-mail válido", sem_cpf: "sem CPF", conflito: "e-mail já usado por outra conta" };
      resultado.aviso = `${resultado.aviso ? resultado.aviso + " " : ""}Acesso não criado (${motivo[acesso.status] ?? "erro"}).`;
    }
  } catch (e) {
    console.error("[matricula-massa] acesso falhou", l.linha, e);
    resultado.aviso = `${resultado.aviso ? resultado.aviso + " " : ""}Acesso não criado (erro).`;
  }

  resultado.ok = true;
  return resultado;
}

/**
 * Cadastra a lista inteira, uma linha por vez: o erro de uma linha vira o resultado dela e NUNCA para as outras.
 * A taxa de matrícula não é cobrada em nenhuma linha.
 */
export async function matricularEmMassa(admin: any, linhas: LinhaMassa[], o: OpcoesMassa, asaas: Asaas | null): Promise<ResultadoLinha[]> {
  const { data: preco } = await admin.from("plan_prices").select("monthly_amount").eq("plan_id", o.planId).eq("cycle", o.cycle).maybeSingle();
  if (!preco) throw new Error("Preço do plano não encontrado para o ciclo selecionado.");
  const { data: plano } = await admin.from("plans").select("name").eq("id", o.planId).maybeSingle();
  const resultados: ResultadoLinha[] = [];
  for (const l of linhas) {
    try {
      resultados.push(await matricularUma(admin, l, o, Number(preco.monthly_amount), plano?.name ?? "Plano", asaas));
    } catch (e) {
      console.error("[matricula-massa] linha", l.linha, e);
      resultados.push({ linha: l.linha, nome: l.nome, ok: false, erro: e instanceof Error ? e.message : "Erro inesperado." });
    }
  }
  return resultados;
}

/** Gera o acesso de quem foi cadastrado em massa e ainda não tem conta (o que o cadastro antigo não fazia). */
export async function gerarAcessosDoLote(admin: any): Promise<{ total: number; criados: number; existentes: number; falhas: Array<{ studentId: string; motivo: string }> }> {
  const { provisionAccessForStudent } = await import("@/lib/account-provisioning.server");
  const { data: cobr } = await admin.from("charges").select("student_id").ilike("notes", "%Cadastro em massa%");
  const ids = [...new Set((cobr ?? []).map((c: { student_id: string }) => c.student_id))] as string[];
  const saida = { total: ids.length, criados: 0, existentes: 0, falhas: [] as Array<{ studentId: string; motivo: string }> };
  for (const id of ids) {
    try {
      const r = await provisionAccessForStudent(id);
      if (r.status === "criado") saida.criados++;
      else if (r.status === "existente") saida.existentes++;
      else saida.falhas.push({ studentId: id, motivo: r.status });
    } catch (e) {
      saida.falhas.push({ studentId: id, motivo: e instanceof Error ? e.message.slice(0, 80) : "erro" });
    }
  }
  return saida;
}
