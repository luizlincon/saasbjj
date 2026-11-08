import type { SupabaseClient } from "@supabase/supabase-js";
import type { CanalEnvio } from "@/lib/avisos/tipos";
import { mesmoTelefone, padraoDeBusca } from "@/lib/segunda-via";
import { emailValido, normalizarTelefone } from "@/lib/whatsapp";

/**
 * Recuperação de senha por WhatsApp. O servidor de e-mail do login não está configurado (o Supabase usa um cliente "noop":
 * o pedido de recuperação responde 200 e nada é enviado), então o link vai pelo WhatsApp, SOMENTE para o celular que já está
 * no cadastro da pessoa. Nunca revela se o cadastro existe: quem pede recebe sempre a mesma resposta.
 *
 * O link aponta para uma página do próprio portal (`/recuperar-senha?t=<token>`), não para o endereço de verificação do
 * login: um link de verificação aberto sozinho (pré-visualização do WhatsApp, antivírus) gastaria o token antes da pessoa.
 * A página só consome o token quando a pessoa define a senha.
 */

type Linha = Record<string, any>;

export interface DepsRecuperacao {
  admin: SupabaseClient;
  whatsapp: CanalEnvio | null;
  /** Endereço público do portal, sem barra no fim. */
  siteUrl: string;
  identificador: string;
  agora?: Date;
}

export type Identificador = { tipo: "email"; valor: string } | { tipo: "cpf"; valor: string } | { tipo: "celular"; valor: string };

/** CPF com os dígitos verificadores certos (11 dígitos, não repetidos). */
function cpfValido(c: string): boolean {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

export function lerIdentificador(bruto: string): Identificador | null {
  const t = bruto.trim();
  if (t.includes("@")) {
    const e = emailValido(t);
    return e ? { tipo: "email", valor: e.toLowerCase() } : null;
  }
  const d = t.replace(/\D/g, "");
  if (cpfValido(d)) return { tipo: "cpf", valor: d };
  if (normalizarTelefone(d)) return { tipo: "celular", valor: d };
  return null;
}

function formatarCpf(d: string) {
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

async function acharPerfil(admin: SupabaseClient, id: Identificador): Promise<Linha | null> {
  const colunas = "id, full_name, email, phone, cpf";
  let linhas: Linha[] = [];
  if (id.tipo === "email") {
    const { data } = await admin.from("profiles").select(colunas).ilike("email", id.valor).limit(3);
    linhas = (data ?? []) as Linha[];
  } else if (id.tipo === "cpf") {
    const { data } = await admin.from("profiles").select(colunas).in("cpf", [id.valor, formatarCpf(id.valor)]).limit(3);
    linhas = (data ?? []) as Linha[];
  } else {
    const { data } = await admin.from("profiles").select(colunas).ilike("phone", padraoDeBusca(id.valor)).limit(10);
    linhas = ((data ?? []) as Linha[]).filter((p) => mesmoTelefone(p["phone"], id.valor));
  }
  // Mais de um cadastro para o mesmo dado: ambíguo, não manda nada (evita mandar o link para a pessoa errada).
  return linhas.length === 1 ? linhas[0]! : null;
}

async function celularDoCadastro(admin: SupabaseClient, perfil: Linha): Promise<string | null> {
  const direto = normalizarTelefone(perfil["phone"]);
  if (direto) return direto;
  for (const tabela of ["students", "guardians", "teachers"]) {
    const { data } = await admin.from(tabela).select("phone").eq("user_id", perfil["id"]).limit(1).maybeSingle();
    const n = normalizarTelefone((data as Linha | null)?.["phone"]);
    if (n) return n;
  }
  return null;
}

const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] ?? "";

/** O resultado serve só para teste e registro interno: a tela NUNCA o mostra (a resposta ao usuário é sempre igual). */
export async function solicitarRecuperacao(deps: DepsRecuperacao): Promise<"enviado" | "ignorado"> {
  const id = lerIdentificador(deps.identificador);
  if (!id || !deps.whatsapp) return "ignorado";

  const perfil = await acharPerfil(deps.admin, id);
  if (!perfil || !perfil["email"]) return "ignorado";
  const celular = await celularDoCadastro(deps.admin, perfil);
  if (!celular) return "ignorado";

  const { data, error } = await deps.admin.auth.admin.generateLink({ type: "recovery", email: String(perfil["email"]) });
  const token = (data as { properties?: { hashed_token?: string } } | null)?.properties?.hashed_token;
  if (error || !token) {
    console.error("[recuperacao-senha] não consegui gerar o link:", error?.message);
    return "ignorado";
  }

  const link = `${deps.siteUrl.replace(/\/+$/, "")}/recuperar-senha?t=${encodeURIComponent(token)}`;
  const agora = deps.agora ?? new Date();
  const r = await deps.whatsapp.enviar({
    canal: "whatsapp",
    destino: celular,
    texto:
      `Olá, ${primeiroNome(String(perfil["full_name"] ?? ""))}. Para criar uma nova senha na Progressive, acesse: ${link}\n` +
      "O link vale por 1 hora e só funciona uma vez. Se não foi você que pediu, ignore esta mensagem.",
    templateKey: "recuperacao_senha",
    variaveis: {},
    idempotencia: `recuperacao:${perfil["id"]}:${Math.floor(agora.getTime() / 600_000)}`,
  });
  if (!r.ok) console.error("[recuperacao-senha] envio falhou:", r.erro);
  return r.ok ? "enviado" : "ignorado";
}
