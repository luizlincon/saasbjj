// Programa de afiliados (só servidor). Escreve com o cliente de serviço; quem chama já checou a permissão.
// REGRA DE OURO: nada aqui pode derrubar matrícula, pagamento ou webhook. Os pontos de ligação com o resto do sistema
// (`registrarIndicacaoSemFalhar`, `liberarComissaoSemFalhar`, `cancelarComissaoSemFalhar`) engolem o erro e só registram no log.
import { exigirAcademiaDoContexto } from "@/lib/tenant.server";
import {
  apenasDigitos,
  baseDaComissao,
  calcularComissao,
  ehAutoindicacao,
  gerarCodigo,
  normalizarCodigo,
  PERCENTUAL_PADRAO,
  problemaDaChavePix,
  resumirIndicacoes,
  tokenValido,
  visitanteValido,
  type ResumoDoAfiliado,
  type SituacaoCadastro,
  type StatusIndicacao,
  type TipoChavePix,
} from "@/lib/afiliados";
import { isValidCPF } from "@/lib/format";

type Admin = any;
type Linha = Record<string, any>;

/** Erro de "tabela não existe" (migration ainda não aplicada): o programa simplesmente não existe ainda. */
const tabelaAusente = (e: { code?: string } | null | undefined) => e?.code === "PGRST205" || e?.code === "42P01";

// ============================================================================================ ligação com o checkout

export type ResultadoIndicacao = { registrada: true; indicacaoId: string } | { registrada: false; motivo: "codigo_invalido" | "auto_indicacao" | "aluno_ja_cadastrado" | "ja_indicado" };

/**
 * Registra que `studentId` veio pelo link do afiliado. Só vale para PESSOA NOVA: aluno que já tinha outra matrícula, o próprio
 * afiliado ou a família dele, código inexistente/desativado e aluno já indicado antes (UNIQUE) são ignorados em silêncio.
 */
export async function registrarIndicacao(
  admin: Admin,
  args: { codigo: string | null | undefined; studentId: string; enrollmentId: string; chargeId: string | null; cpfs: Array<string | null | undefined>; telefones: Array<string | null | undefined> },
): Promise<ResultadoIndicacao> {
  const codigo = normalizarCodigo(args.codigo);
  if (!codigo) return { registrada: false, motivo: "codigo_invalido" };
  const { data: afiliado, error } = await admin.from("afiliados").select("id, cpf, telefone, percentual, ativo").eq("codigo", codigo).maybeSingle();
  if (error) throw error;
  if (!afiliado || !afiliado.ativo) return { registrada: false, motivo: "codigo_invalido" };
  if (ehAutoindicacao({ cpf: afiliado.cpf, telefone: afiliado.telefone }, { cpfs: args.cpfs, telefones: args.telefones })) return { registrada: false, motivo: "auto_indicacao" };

  // Pessoa nova: nenhuma OUTRA matrícula antes desta.
  const { data: outras, error: erroOutras } = await admin.from("enrollments").select("id").eq("student_id", args.studentId).neq("id", args.enrollmentId).limit(1);
  if (erroOutras) throw erroOutras;
  if ((outras ?? []).length > 0) return { registrada: false, motivo: "aluno_ja_cadastrado" };

  const { data, error: erroInsert } = await admin
    .from("afiliado_indicacoes")
    .insert({ afiliado_id: afiliado.id, student_id: args.studentId, enrollment_id: args.enrollmentId, charge_id: args.chargeId, percentual: Number(afiliado.percentual) })
    .select("id")
    .single();
  if (erroInsert) {
    if (erroInsert.code === "23505") return { registrada: false, motivo: "ja_indicado" };
    throw erroInsert;
  }
  return { registrada: true, indicacaoId: String(data.id) };
}

/** Versão para o checkout: nunca lança (a matrícula não pode falhar por causa de comissão). */
export async function registrarIndicacaoSemFalhar(admin: Admin, args: Parameters<typeof registrarIndicacao>[1]): Promise<void> {
  if (!normalizarCodigo(args.codigo)) return;
  try {
    const r = await registrarIndicacao(admin, args);
    if (!r.registrada && r.motivo !== "codigo_invalido") console.warn(`[afiliados] indicação ignorada (${r.motivo}) aluno=${args.studentId}`);
  } catch (e) {
    if (!tabelaAusente(e as { code?: string })) console.error("[afiliados] não consegui registrar a indicação:", e);
  }
}

// ============================================================================================ ligação com o pagamento

/**
 * Cobrança paga: se ela é a 1ª MENSALIDADE de uma matrícula indicada, libera a comissão (aguardando → liberada). Idempotente: a
 * troca de status é condicional, então webhook repetido, pagamento manual e conciliação nunca geram comissão em dobro.
 */
export async function liberarComissaoDaCobranca(admin: Admin, chargeId: string): Promise<{ liberada: boolean; valor?: number }> {
  const { data: cobranca, error } = await admin.from("charges").select("id, status, amount, description, product_id, enrollment_id").eq("id", chargeId).maybeSingle();
  if (error) throw error;
  if (!cobranca || cobranca.status !== "pago" || !cobranca.enrollment_id) return { liberada: false };

  const { data: indicacao, error: erroInd } = await admin
    .from("afiliado_indicacoes")
    .select("id, afiliado_id, status, percentual, charge_id")
    .eq("enrollment_id", cobranca.enrollment_id)
    .maybeSingle();
  if (erroInd) throw erroInd;
  if (!indicacao || indicacao.status !== "aguardando") return { liberada: false };

  const { data: matricula } = await admin.from("enrollments").select("signup_fee").eq("id", cobranca.enrollment_id).maybeSingle();
  const base = baseDaComissao({
    valor: Number(cobranca.amount),
    descricao: cobranca.description,
    ehProduto: !!cobranca.product_id,
    ehPrimeiraCobranca: indicacao.charge_id === cobranca.id,
    taxaDeMatricula: Number(matricula?.signup_fee ?? 0),
  });
  if (base === null) return { liberada: false };
  const valor = calcularComissao(base, Number(indicacao.percentual));
  if (valor <= 0) return { liberada: false };

  const { data: trocou, error: erroUpd } = await admin
    .from("afiliado_indicacoes")
    .update({ status: "liberada", base, valor_comissao: valor, charge_liberadora_id: cobranca.id, liberada_em: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", indicacao.id)
    .eq("status", "aguardando")
    .select("id");
  if (erroUpd) throw erroUpd;
  return (trocou ?? []).length > 0 ? { liberada: true, valor } : { liberada: false };
}

export async function liberarComissaoSemFalhar(admin: Admin, chargeId: string): Promise<void> {
  try {
    await liberarComissaoDaCobranca(admin, chargeId);
  } catch (e) {
    if (!tabelaAusente(e as { code?: string })) console.error("[afiliados] não consegui liberar a comissão da cobrança", chargeId, e);
  }
}

/**
 * Estorno da cobrança que gerou a comissão: se ainda não foi paga ao afiliado, cancela; se JÁ foi paga, marca "revisar" (a
 * administração decide: o dinheiro já saiu e o sistema nunca desfaz pagamento sozinho).
 */
export async function cancelarComissaoDaCobranca(admin: Admin, chargeId: string): Promise<void> {
  const { data: indicacoes, error } = await admin.from("afiliado_indicacoes").select("id, status").eq("charge_liberadora_id", chargeId);
  if (error) throw error;
  for (const i of (indicacoes ?? []) as Linha[]) {
    if (i["status"] === "liberada") {
      await admin.from("afiliado_indicacoes").update({ status: "cancelada", motivo: "Cobrança estornada antes do pagamento da comissão", updated_at: new Date().toISOString() }).eq("id", i["id"]).eq("status", "liberada");
    } else if (i["status"] === "paga") {
      await admin.from("afiliado_indicacoes").update({ status: "revisar", motivo: "Cobrança estornada DEPOIS de a comissão ser paga", updated_at: new Date().toISOString() }).eq("id", i["id"]).eq("status", "paga");
    }
  }
}

export async function cancelarComissaoSemFalhar(admin: Admin, chargeId: string): Promise<void> {
  try {
    await cancelarComissaoDaCobranca(admin, chargeId);
  } catch (e) {
    if (!tabelaAusente(e as { code?: string })) console.error("[afiliados] não consegui cancelar a comissão da cobrança", chargeId, e);
  }
}

// ============================================================================================ administração

export interface DadosDoAfiliado {
  nome: string;
  cpf: string;
  telefone?: string | null | undefined;
  email?: string | null | undefined;
  pixTipo?: TipoChavePix | null | undefined;
  pixChave?: string | null | undefined;
  percentual?: number | undefined;
  observacao?: string | null | undefined;
  codigo?: string | undefined;
}

function limpar(d: DadosDoAfiliado) {
  const nome = d.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 2) throw new Error("Informe o nome do afiliado.");
  const cpf = apenasDigitos(d.cpf);
  if (cpf.length !== 11 || !isValidCPF(cpf)) throw new Error("CPF do afiliado inválido. Confira os números.");
  const telefone = apenasDigitos(d.telefone) || null;
  if (telefone && (telefone.length < 10 || telefone.length > 13)) throw new Error("Telefone inválido.");
  const percentual = d.percentual ?? PERCENTUAL_PADRAO;
  if (!(percentual > 0 && percentual <= 100)) throw new Error("O percentual precisa ficar entre 0 e 100.");
  const pixChave = d.pixChave?.trim() || null;
  const pixTipo = pixChave ? (d.pixTipo ?? null) : null;
  if (pixChave) {
    if (!pixTipo) throw new Error("Informe o tipo da chave Pix.");
    const p = problemaDaChavePix(pixTipo, pixChave);
    if (p) throw new Error(p);
  }
  return { nome, cpf, telefone, email: d.email?.trim() || null, pix_tipo: pixTipo, pix_chave: pixChave, percentual, observacao: d.observacao?.trim() || null };
}

/** Cria o afiliado com um código único (gerado, a menos que a administração escolha um). */
export async function criarAfiliado(
  admin: Admin,
  dados: DadosDoAfiliado,
  criadoPor: string | null,
  aleatorio: () => number = Math.random,
  extra: Record<string, unknown> = {},
): Promise<{ id: string; codigo: string; tokenPainel: string | null }> {
  const base = limpar(dados);
  const escolhido = dados.codigo?.trim() ? normalizarCodigo(dados.codigo) : null;
  if (dados.codigo?.trim() && !escolhido) throw new Error("O código precisa ter de 4 a 12 letras ou números.");
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const codigo = escolhido ?? gerarCodigo(aleatorio);
    const { data, error } = await admin.from("afiliados").insert({ ...base, codigo, created_by: criadoPor, ...extra }).select("id, codigo, token_painel").single();
    if (!error) return { id: String(data.id), codigo: String(data.codigo), tokenPainel: data.token_painel ? String(data.token_painel) : null };
    if (error.code === "23505") {
      if (/cpf/i.test(String(error.message))) throw new Error("Já existe um afiliado com este CPF.");
      if (escolhido) throw new Error("Já existe um afiliado com este código.");
      continue; // código gerado colidiu: sorteia outro
    }
    throw error;
  }
  throw new Error("Não consegui gerar um código livre. Tente de novo.");
}

/** Edita dados do afiliado. O CÓDIGO nunca muda (os links já divulgados continuam valendo); o percentual novo só vale para indicações FUTURAS. */
export async function atualizarAfiliado(admin: Admin, id: string, dados: DadosDoAfiliado & { ativo?: boolean | undefined }): Promise<void> {
  const base = limpar(dados);
  const { error } = await admin
    .from("afiliados")
    .update({ ...base, ...(dados.ativo === undefined ? {} : { ativo: dados.ativo }), updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    if (error.code === "23505") throw new Error("Já existe um afiliado com este CPF.");
    throw error;
  }
}

export async function definirAtivo(admin: Admin, id: string, ativo: boolean): Promise<void> {
  // Ativar só quem está APROVADO: quem espera decisão (ou foi recusado) não pode ganhar comissão por este atalho.
  let consulta = admin.from("afiliados").update({ ativo, updated_at: new Date().toISOString() }).eq("id", id);
  if (ativo) consulta = consulta.eq("situacao", "aprovado");
  const { data, error } = await consulta.select("id");
  if (error) throw error;
  if (ativo && (data ?? []).length === 0) throw new Error("Este afiliado ainda não foi aprovado. Aprove o cadastro primeiro.");
}

// ============================================================================================ convite e cadastro

export interface ConviteAberto {
  id: string;
  token: string;
  nota: string | null;
  percentual: number;
  expiraEm: string;
  /** Link para várias pessoas: cada uma que se cadastra vira um afiliado com o próprio código. */
  multiuso: boolean;
}

/** Quanto vale um link de várias pessoas (o de uso único vale 14 dias, o padrão do banco). */
export const DIAS_DO_CONVITE_MULTIUSO = 30;

/**
 * Cria o link de convite. Uso único (14 dias) para uma pessoa, ou `multiuso` (30 dias) para várias: cada cadastro gera um
 * afiliado novo, com código próprio, que a administração aprova um a um. A administração envia o link ao(s) futuro(s) afiliado(s).
 */
export async function criarConvite(
  admin: Admin,
  args: { nota?: string | null | undefined; percentual?: number | undefined; multiuso?: boolean | undefined; por: string | null },
  agora: Date = new Date(),
): Promise<ConviteAberto> {
  const percentual = args.percentual ?? PERCENTUAL_PADRAO;
  if (!(percentual > 0 && percentual <= 100)) throw new Error("O percentual precisa ficar entre 0 e 100.");
  const linha: Record<string, unknown> = { nota: args.nota?.trim().slice(0, 120) || null, percentual, criado_por: args.por };
  if (args.multiuso) {
    linha["multiuso"] = true;
    linha["expira_em"] = new Date(agora.getTime() + DIAS_DO_CONVITE_MULTIUSO * 86_400_000).toISOString();
  }
  const { data, error } = await admin.from("afiliado_convites").insert(linha).select("*").single();
  if (error) throw error;
  return { id: String(data.id), token: String(data.token), nota: data.nota ?? null, percentual: Number(data.percentual), expiraEm: String(data.expira_em), multiuso: data.multiuso === true };
}

/** Convites que ainda valem (não usados, não revogados, não vencidos). */
export async function listarConvites(admin: Admin, agora: Date = new Date()): Promise<ConviteAberto[]> {
  const { data, error } = await admin
    .from("afiliado_convites")
    .select("*")
    .is("usado_em", null)
    .is("revogado_em", null)
    .gt("expira_em", agora.toISOString())
    .order("created_at", { ascending: false });
  if (error) {
    if (tabelaAusente(error)) return [];
    throw error;
  }
  return ((data ?? []) as Linha[]).map((c) => ({ id: c["id"], token: c["token"], nota: c["nota"] ?? null, percentual: Number(c["percentual"]), expiraEm: c["expira_em"], multiuso: c["multiuso"] === true }));
}

export async function revogarConvite(admin: Admin, id: string): Promise<void> {
  const { data, error } = await admin.from("afiliado_convites").update({ revogado_em: new Date().toISOString() }).eq("id", id).is("usado_em", null).select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) throw new Error("Este convite já foi usado.");
}

export type ConviteConferido = { valido: true; nota: string | null } | { valido: false };

/** Confere o convite na tela pública. Não diz POR QUE falhou (usado, vencido ou inexistente): quem adivinha não aprende nada. */
export async function conferirConvite(admin: Admin, token: string, agora: Date = new Date()): Promise<ConviteConferido> {
  if (!tokenValido(token)) return { valido: false };
  const { data, error } = await admin.from("afiliado_convites").select("nota, usado_em, revogado_em, expira_em").eq("token", token).maybeSingle();
  if (error) {
    if (tabelaAusente(error)) return { valido: false };
    throw error;
  }
  if (!data || data.usado_em || data.revogado_em || new Date(data.expira_em).getTime() <= agora.getTime()) return { valido: false };
  return { valido: true, nota: data.nota ?? null };
}

export interface CadastroDoAfiliado {
  nome: string;
  cpf: string;
  telefone?: string | null | undefined;
  email?: string | null | undefined;
  pixTipo: TipoChavePix;
  pixChave: string;
}

/**
 * A pessoa se cadastra pelo convite. O afiliado nasce PENDENTE e INATIVO (o link de indicação dele não conta até a aprovação).
 * O convite é "pego" ANTES, de forma atômica (update condicional): dois envios ao mesmo tempo nunca criam dois afiliados; se o
 * cadastro falhar (CPF repetido, dado inválido), o convite é devolvido para a pessoa corrigir e tentar de novo.
 */
export async function cadastrarPorConvite(admin: Admin, token: string, dados: CadastroDoAfiliado, aleatorio: () => number = Math.random, agora: Date = new Date()): Promise<{ tokenPainel: string }> {
  if (!tokenValido(token)) throw new Error("Este convite não é válido.");
  if (!dados.pixChave?.trim()) throw new Error("Informe a sua chave Pix: é por ela que a comissão é paga.");

  // Link de várias pessoas: não é "gasto"; cada cadastro cria um afiliado próprio (o CPF único impede repetir a mesma pessoa).
  const { data: lido, error: erroLer } = await admin.from("afiliado_convites").select("*").eq("token", token).maybeSingle();
  if (erroLer) throw erroLer;
  if (lido?.multiuso === true) {
    if (lido.revogado_em || new Date(lido.expira_em).getTime() <= agora.getTime()) throw new Error("Este convite não é mais válido. Peça um novo à administração.");
    const criado = await criarAfiliado(admin, { ...dados, percentual: Number(lido.percentual) }, null, aleatorio, { situacao: "pendente", ativo: false, origem: "convite" });
    if (!criado.tokenPainel) throw new Error("Não consegui concluir o cadastro. Tente de novo.");
    return { tokenPainel: criado.tokenPainel };
  }

  const { data: pego, error: erroPegar } = await admin
    .from("afiliado_convites")
    .update({ usado_em: agora.toISOString() })
    .eq("token", token)
    .is("usado_em", null)
    .is("revogado_em", null)
    .gt("expira_em", agora.toISOString())
    .select("id, percentual");
  if (erroPegar) throw erroPegar;
  const convite = (pego ?? [])[0] as Linha | undefined;
  if (!convite) throw new Error("Este convite não é mais válido. Peça um novo à administração.");

  try {
    const criado = await criarAfiliado(admin, { ...dados, percentual: Number(convite["percentual"]) }, null, aleatorio, { situacao: "pendente", ativo: false, origem: "convite" });
    if (!criado.tokenPainel) throw new Error("Não consegui concluir o cadastro. Tente de novo.");
    await admin.from("afiliado_convites").update({ afiliado_id: criado.id }).eq("id", convite["id"]);
    return { tokenPainel: criado.tokenPainel };
  } catch (e) {
    await admin.from("afiliado_convites").update({ usado_em: null }).eq("id", convite["id"]); // devolve o convite
    throw e;
  }
}

/** Aprova ou recusa um cadastro que está pendente. Só vale uma vez (a troca é condicional). */
export async function decidirCadastro(admin: Admin, args: { id: string; decisao: "aprovar" | "recusar"; motivo?: string | undefined; por: string | null }): Promise<void> {
  const motivo = args.motivo?.trim() ?? "";
  if (args.decisao === "recusar" && motivo.length < 3) throw new Error("Explique o motivo da recusa.");
  const agora = new Date().toISOString();
  const campos =
    args.decisao === "aprovar"
      ? { situacao: "aprovado", ativo: true, motivo_recusa: null }
      : { situacao: "recusado", ativo: false, motivo_recusa: motivo.slice(0, 300) };
  const { data, error } = await admin
    .from("afiliados")
    .update({ ...campos, decidido_em: agora, decidido_por: args.por, updated_at: agora })
    .eq("id", args.id)
    .eq("situacao", "pendente")
    .select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) throw new Error("Este cadastro já foi decidido. Atualize a página.");
}

// ============================================================================================ cliques e painel do afiliado

/** Conta o clique no link (1 por aparelho por dia). Só vale para afiliado aprovado e ativo. Nunca lança: contar não pode atrapalhar a visita. */
export async function registrarCliqueSemFalhar(admin: Admin, codigoBruto: string | null | undefined, visitante: unknown): Promise<void> {
  const codigo = normalizarCodigo(codigoBruto);
  if (!codigo || !visitanteValido(visitante)) return;
  try {
    const { data: afiliado } = await admin.from("afiliados").select("id, ativo, situacao").eq("codigo", codigo).maybeSingle();
    if (!afiliado || !afiliado.ativo || afiliado.situacao !== "aprovado") return;
    const { error } = await admin.from("afiliado_cliques").insert({ afiliado_id: afiliado.id, visitante });
    if (error && error.code !== "23505" && !tabelaAusente(error)) console.error("[afiliados] não consegui contar o clique:", error);
  } catch (e) {
    console.error("[afiliados] não consegui contar o clique:", e);
  }
}

export interface CliquesDoAfiliado {
  pessoas: number;
  visitas: number;
}

async function cliquesPorAfiliado(admin: Admin, afiliadoId: string | null): Promise<Map<string, CliquesDoAfiliado>> {
  const mapa = new Map<string, CliquesDoAfiliado>();
  const { data, error } = await admin.rpc("afiliado_cliques_resumo", { _afiliado: afiliadoId, _academia: exigirAcademiaDoContexto("afiliado_cliques_resumo") });
  if (error) {
    if (!tabelaAusente(error) && error.code !== "PGRST202" && error.code !== "42883") console.error("[afiliados] resumo de cliques:", error);
    return mapa; // sem a função (migration pendente): zeros
  }
  for (const l of (data ?? []) as Linha[]) mapa.set(String(l["out_afiliado_id"]), { pessoas: Number(l["out_pessoas"]), visitas: Number(l["out_visitas"]) });
  return mapa;
}

export interface PainelDoAfiliado {
  nome: string;
  codigo: string;
  percentual: number;
  situacao: SituacaoCadastro;
  ativo: boolean;
  motivoRecusa: string | null;
  cliques: CliquesDoAfiliado;
  resumo: ResumoDoAfiliado;
  /** Só o primeiro nome da pessoa indicada (o afiliado não precisa do nome completo de ninguém). */
  indicacoes: Array<{ primeiroNome: string; status: StatusIndicacao; valorComissao: number | null; em: string }>;
}

/** O que o afiliado vê no painel dele (aberto pelo link secreto). Token inválido ou inexistente = nada. */
export async function painelDoAfiliado(admin: Admin, token: string): Promise<PainelDoAfiliado | null> {
  if (!tokenValido(token)) return null;
  const { data: a, error } = await admin.from("afiliados").select("id, nome, codigo, percentual, situacao, ativo, motivo_recusa").eq("token_painel", token).maybeSingle();
  if (error) {
    if (tabelaAusente(error)) return null;
    throw error;
  }
  if (!a) return null;
  const aprovado = a.situacao === "aprovado";
  const { data: ind, error: erroInd } = aprovado
    ? await admin.from("afiliado_indicacoes").select("status, valor_comissao, created_at, students(full_name)").eq("afiliado_id", a.id).order("created_at", { ascending: false })
    : { data: [], error: null };
  if (erroInd) throw erroInd;
  const linhas = (ind ?? []) as Linha[];
  const cliques = aprovado ? ((await cliquesPorAfiliado(admin, String(a.id))).get(String(a.id)) ?? { pessoas: 0, visitas: 0 }) : { pessoas: 0, visitas: 0 };
  return {
    nome: a.nome,
    codigo: a.codigo,
    percentual: Number(a.percentual),
    situacao: a.situacao,
    ativo: !!a.ativo,
    motivoRecusa: a.situacao === "recusado" ? (a.motivo_recusa ?? null) : null,
    cliques,
    resumo: resumirIndicacoes(linhas.map((i) => ({ status: i["status"], valor_comissao: i["valor_comissao"] === null ? null : Number(i["valor_comissao"]) }))),
    indicacoes: linhas
      .filter((i) => i["status"] !== "cancelada")
      .map((i) => ({
        primeiroNome: String(i["students"]?.full_name ?? "—").trim().split(/\s+/)[0] ?? "—",
        status: i["status"],
        valorComissao: i["valor_comissao"] === null ? null : Number(i["valor_comissao"]),
        em: String(i["created_at"]).slice(0, 10),
      })),
  };
}

export interface AfiliadoComResumo {
  id: string;
  nome: string;
  cpf: string;
  telefone: string | null;
  email: string | null;
  pixTipo: string | null;
  pixChave: string | null;
  codigo: string;
  percentual: number;
  ativo: boolean;
  observacao: string | null;
  situacao: SituacaoCadastro;
  origem: "admin" | "convite";
  motivoRecusa: string | null;
  /** Link secreto do painel do afiliado (a administração reenvia se ele perder). */
  tokenPainel: string | null;
  cliques: CliquesDoAfiliado;
  resumo: ResumoDoAfiliado;
}

export async function listarAfiliados(admin: Admin): Promise<{ disponivel: boolean; afiliados: AfiliadoComResumo[] }> {
  const { data, error } = await admin.from("afiliados").select("*").order("created_at", { ascending: false });
  if (error) {
    if (tabelaAusente(error)) return { disponivel: false, afiliados: [] };
    throw error;
  }
  const { data: indicacoes, error: erroInd } = await admin.from("afiliado_indicacoes").select("afiliado_id, status, valor_comissao");
  if (erroInd) throw erroInd;
  const porAfiliado = new Map<string, Array<{ status: StatusIndicacao; valor_comissao: number | null }>>();
  for (const i of (indicacoes ?? []) as Linha[]) {
    const lista = porAfiliado.get(i["afiliado_id"]) ?? [];
    lista.push({ status: i["status"], valor_comissao: i["valor_comissao"] === null ? null : Number(i["valor_comissao"]) });
    porAfiliado.set(i["afiliado_id"], lista);
  }
  const cliques = await cliquesPorAfiliado(admin, null);
  return {
    disponivel: true,
    afiliados: ((data ?? []) as Linha[]).map((a) => ({
      id: a["id"],
      nome: a["nome"],
      cpf: a["cpf"],
      telefone: a["telefone"] ?? null,
      email: a["email"] ?? null,
      pixTipo: a["pix_tipo"] ?? null,
      pixChave: a["pix_chave"] ?? null,
      codigo: a["codigo"],
      percentual: Number(a["percentual"]),
      ativo: !!a["ativo"],
      observacao: a["observacao"] ?? null,
      situacao: (a["situacao"] ?? "aprovado") as SituacaoCadastro,
      origem: (a["origem"] ?? "admin") as "admin" | "convite",
      motivoRecusa: a["motivo_recusa"] ?? null,
      tokenPainel: a["token_painel"] ?? null,
      cliques: cliques.get(String(a["id"])) ?? { pessoas: 0, visitas: 0 },
      resumo: resumirIndicacoes(porAfiliado.get(a["id"]) ?? []),
    })),
  };
}

export interface IndicacaoDetalhada {
  id: string;
  aluno: string;
  status: StatusIndicacao;
  percentual: number;
  base: number | null;
  valorComissao: number | null;
  indicadoEm: string;
  liberadaEm: string | null;
  pagaEm: string | null;
  motivo: string | null;
}

export async function indicacoesDoAfiliado(admin: Admin, afiliadoId: string): Promise<IndicacaoDetalhada[]> {
  const { data, error } = await admin
    .from("afiliado_indicacoes")
    .select("id, status, percentual, base, valor_comissao, created_at, liberada_em, paga_em, motivo, students(full_name)")
    .eq("afiliado_id", afiliadoId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as Linha[]).map((i) => ({
    id: i["id"],
    aluno: i["students"]?.full_name ?? "—",
    status: i["status"],
    percentual: Number(i["percentual"]),
    base: i["base"] === null ? null : Number(i["base"]),
    valorComissao: i["valor_comissao"] === null ? null : Number(i["valor_comissao"]),
    indicadoEm: i["created_at"],
    liberadaEm: i["liberada_em"] ?? null,
    pagaEm: i["paga_em"] ?? null,
    motivo: i["motivo"] ?? null,
  }));
}

/** Marca como PAGAS as comissões liberadas escolhidas (o Pix é feito fora do sistema). Tudo ou nada, no banco. */
export async function pagarComissoes(admin: Admin, args: { afiliadoId: string; indicacaoIds: string[]; pagoEm: string; observacao?: string | undefined; por: string | null }): Promise<{ valor: number; quantidade: number }> {
  if (args.indicacaoIds.length === 0) throw new Error("Escolha ao menos uma comissão.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.pagoEm)) throw new Error("Data do pagamento inválida.");
  // A função SQL ignora academias (SECURITY DEFINER): confere antes, com consulta escopada, que o afiliado é desta academia.
  const { data: dono, error: erroDono } = await admin.from("afiliados").select("id").eq("id", args.afiliadoId).maybeSingle();
  if (erroDono) throw erroDono;
  if (!dono) throw new Error("Afiliado não encontrado.");
  const { data, error } = await admin.rpc("pagar_comissoes", { _afiliado: args.afiliadoId, _ids: [...new Set(args.indicacaoIds)], _pago_em: args.pagoEm, _obs: args.observacao ?? null, _por: args.por });
  if (error) {
    if (/indicacoes_invalidas/.test(String(error.message))) throw new Error("Alguma comissão já foi paga ou mudou de situação. Atualize a página.");
    throw error;
  }
  const linha = Array.isArray(data) ? data[0] : data;
  return { valor: Number(linha?.out_valor ?? 0), quantidade: Number(linha?.out_quantidade ?? 0) };
}

/** Cancela uma indicação que ainda não foi paga (fraude, erro de cadastro). Paga não se cancela por aqui. */
export async function cancelarIndicacao(admin: Admin, id: string, motivo: string): Promise<void> {
  const m = motivo.trim();
  if (m.length < 3) throw new Error("Explique o motivo do cancelamento.");
  const { data, error } = await admin
    .from("afiliado_indicacoes")
    .update({ status: "cancelada", motivo: m.slice(0, 300), updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["aguardando", "liberada", "revisar"])
    .select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) throw new Error("Esta indicação não pode mais ser cancelada.");
}
