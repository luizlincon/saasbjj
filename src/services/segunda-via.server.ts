import type { SupabaseClient } from "@supabase/supabase-js";
import { mesmoTelefone, nomeAbreviado, padraoDeBusca } from "@/lib/segunda-via";
import { normalizarTelefone } from "@/lib/whatsapp";

/**
 * 2ª via pública da mensalidade: o responsável digita só o celular, confere nome e foto do aluno e recebe o PIX da parcela atual. Detalhes e outras mensalidades só com login.
 * Sem login de propósito. Por isso:
 *  - o telefone precisa casar com o cadastro (do aluno ou do responsável), conferido de novo no 2º passo;
 *  - a tela pública só vê o nome abreviado, a foto e as cobranças em aberto: nunca CPF, e-mail, endereço ou telefone;
 *  - quem limita a frequência das consultas é a camada de cima (`segunda-via.functions.ts`).
 * O pagamento é baixado sozinho pelo webhook do Asaas.
 */

export interface AlunoSegundaVia {
  id: string;
  nome: string;
  foto: string | null;
}

export interface CobrancaSegundaVia {
  id: string;
  vencimento: string;
  valor: number;
  descricao: string;
  atrasada: boolean;
  pixCopiaECola: string | null;
  qrCode: string | null;
  linkFatura: string | null;
}

export interface AsaasSegundaVia {
  getPixQrCode(paymentId: string): Promise<{ payload?: string | null; encodedImage?: string | null }>;
}

type Linha = Record<string, any>;
const ABERTAS = ["pendente", "vencido"];

/** Alunos ligados ao celular: o próprio aluno ou o responsável (pagador ou não) com esse número. */
async function alunosDoCelular(supabase: SupabaseClient, telefone: string): Promise<Linha[]> {
  const normalizado = normalizarTelefone(telefone);
  if (!normalizado) return [];
  const padrao = padraoDeBusca(normalizado.slice(2));

  const [responsaveis, alunosDiretos] = await Promise.all([
    supabase.from("guardians").select("id, phone").ilike("phone", padrao).limit(30),
    supabase.from("students").select("id, full_name, photo_url, phone").ilike("phone", padrao).limit(30),
  ]);
  if (responsaveis.error) throw responsaveis.error;
  if (alunosDiretos.error) throw alunosDiretos.error;

  const idsResponsaveis = ((responsaveis.data ?? []) as Linha[])
    .filter((g) => mesmoTelefone(g["phone"], telefone))
    .map((g) => String(g["id"]));

  const encontrados = new Map<string, Linha>();
  for (const a of (alunosDiretos.data ?? []) as Linha[]) {
    if (mesmoTelefone(a["phone"], telefone)) encontrados.set(String(a["id"]), a);
  }

  if (idsResponsaveis.length) {
    const { data: vinculos, error } = await supabase
      .from("guardian_students")
      .select("student_id")
      .in("guardian_id", idsResponsaveis);
    if (error) throw error;
    const ids = [...new Set(((vinculos ?? []) as Linha[]).map((v) => String(v["student_id"])))];
    if (ids.length) {
      const { data: filhos, error: eF } = await supabase
        .from("students")
        .select("id, full_name, photo_url")
        .in("id", ids);
      if (eF) throw eF;
      for (const a of (filhos ?? []) as Linha[]) encontrados.set(String(a["id"]), a);
    }
  }
  return [...encontrados.values()];
}

export async function buscarAlunosPorCelular(deps: {
  supabase: SupabaseClient;
  telefone: string;
}): Promise<AlunoSegundaVia[]> {
  const alunos = await alunosDoCelular(deps.supabase, deps.telefone);
  if (!alunos.length) return [];

  return alunos.map((a) => ({
    id: String(a["id"]),
    nome: nomeAbreviado(String(a["full_name"] ?? "")),
    foto: (a["photo_url"] as string | null) ?? null,
  }));
}

export async function gerarSegundaVia(deps: {
  supabase: SupabaseClient;
  asaas: AsaasSegundaVia;
  telefone: string;
  studentId: string;
  hoje: string;
}): Promise<CobrancaSegundaVia[]> {
  const { supabase } = deps;
  // O aluno precisa pertencer ao celular informado: o id sozinho não dá acesso a nada.
  const alunos = await alunosDoCelular(supabase, deps.telefone);
  if (!alunos.some((a) => String(a["id"]) === deps.studentId)) {
    throw new Error("Não encontramos esse aluno para o celular informado.");
  }

  const { data, error } = await supabase
    .from("charges")
    .select("id, amount, due_date, description, asaas_payment_id, pix_copy_paste, pix_qr_code, invoice_url")
    .eq("student_id", deps.studentId)
    .in("status", ABERTAS)
    .order("due_date", { ascending: true })
    .limit(1); // só a parcela atual (a mais antiga em aberto); o resto exige login
  if (error) throw error;

  const saida: CobrancaSegundaVia[] = [];
  for (const c of (data ?? []) as Linha[]) {
    let copia = (c["pix_copy_paste"] as string | null) ?? null;
    let qr = (c["pix_qr_code"] as string | null) ?? null;
    if (!copia && c["asaas_payment_id"]) {
      try {
        const pix = await deps.asaas.getPixQrCode(String(c["asaas_payment_id"]));
        copia = pix.payload ?? null;
        qr = pix.encodedImage ?? null;
        if (copia) {
          await supabase.from("charges").update({ pix_copy_paste: copia, pix_qr_code: qr }).eq("id", c["id"]);
        }
      } catch (e) {
        console.error("[segunda-via] PIX indisponível para", c["id"], e);
      }
    }
    saida.push({
      id: String(c["id"]),
      vencimento: String(c["due_date"]),
      valor: Number(c["amount"]),
      descricao: String(c["description"] ?? "Mensalidade"),
      atrasada: String(c["due_date"]) < deps.hoje,
      pixCopiaECola: copia,
      qrCode: qr,
      linkFatura: (c["invoice_url"] as string | null) ?? null,
    });
  }
  return saida;
}
