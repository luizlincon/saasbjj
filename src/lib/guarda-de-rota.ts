import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/**
 * Apoio às barreiras de rota (`_authenticated`, `_admin`, `_staff`). Elas rodavam EM FILA a cada troca de aba: uma ida ao servidor de login
 * para conferir o usuário (nas três camadas) e outra para ler os papéis. Aqui o resultado POSITIVO fica guardado por alguns instantes.
 *
 * Isto só evita abrir a tela: a autorização real continua sendo do banco (RLS) e das funções de servidor, que conferem a cada chamada.
 * Um papel retirado deixa de abrir a tela em no máximo `VALIDADE_PAPEL_MS`; login e logout limpam tudo na hora. Resultado negativo
 * (sem usuário, sem papel) nunca é guardado: quem acabou de ganhar acesso entra de imediato.
 */

const VALIDADE_USUARIO_MS = 60_000;
const VALIDADE_PAPEL_MS = 120_000;

interface Guardado<T> {
  em: number;
  valor: Promise<T>;
}

let usuario: Guardado<User | null> | null = null;
const papeis = new Map<string, Guardado<boolean>>();
let ouvindo = false;

function limpar() {
  usuario = null;
  papeis.clear();
}

function ouvirMudancasDeSessao() {
  if (ouvindo || typeof window === "undefined") return;
  ouvindo = true;
  supabase.auth.onAuthStateChange((evento) => {
    if (evento === "SIGNED_IN" || evento === "SIGNED_OUT" || evento === "USER_UPDATED") limpar();
  });
}

/** O usuário logado, conferido no servidor de login no máximo uma vez por minuto. `null` = sem login válido. */
export async function usuarioDaBarreira(agora: () => number = Date.now): Promise<User | null> {
  ouvirMudancasDeSessao();
  if (usuario && agora() - usuario.em < VALIDADE_USUARIO_MS) return usuario.valor;
  const valor = supabase.auth
    .getUser()
    .then(({ data, error }) => (error || !data.user ? null : data.user))
    .catch(() => null);
  const guardado = { em: agora(), valor };
  usuario = guardado;
  const u = await valor;
  if (!u && usuario === guardado) usuario = null;
  return u;
}

/** O usuário tem algum destes papéis? */
export async function temAlgumPapel(userId: string, papeisAceitos: readonly string[], agora: () => number = Date.now): Promise<boolean> {
  ouvirMudancasDeSessao();
  const chave = `${userId}:${[...papeisAceitos].sort().join(",")}`;
  const g = papeis.get(chave);
  if (g && agora() - g.em < VALIDADE_PAPEL_MS) return g.valor;
  const valor = Promise.resolve(
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", [...papeisAceitos] as never)
      // limit(1): quem acumula papéis (ex.: admin e admin_master) não pode ser barrado por erro de várias linhas.
      .limit(1)
      .maybeSingle(),
  )
    .then(({ data }) => !!data)
    .catch(() => false);
  const guardado = { em: agora(), valor };
  papeis.set(chave, guardado);
  const ok = await valor;
  if (!ok && papeis.get(chave) === guardado) papeis.delete(chave);
  return ok;
}
