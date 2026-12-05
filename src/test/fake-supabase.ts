/**
 * Supabase falso para testes: toda cadeia (`.from(t).select().eq()...`) termina devolvendo a resposta
 * configurada para a tabela, e cada chamada de método é registrada em `chamadas`.
 */

export type Resposta = { data?: unknown; error?: unknown; count?: number };

/**
 * Resposta fixa da tabela, ou função que decide pela cadeia: recebe os nomes dos métodos já chamados nela
 * (ex.: `["update", "eq", "select"]`), para a mesma tabela responder diferente a uma listagem e a uma reserva.
 */
export type RespostaTabela = Resposta | ((metodos: string[]) => Resposta);

export interface Chamada {
  tabela: string;
  metodo: string;
  args: unknown[];
}

export function fakeSupabase(respostas: Record<string, RespostaTabela>) {
  const chamadas: Chamada[] = [];
  const from = (tabela: string) => {
    const metodos: string[] = [];
    const cadeia: unknown = new Proxy(
      {},
      {
        get(_alvo, prop: string) {
          if (prop === "then") {
            const config = respostas[tabela];
            const r = (typeof config === "function" ? config(metodos) : config) ?? {};
            return (resolve: (v: unknown) => void) => resolve({ data: r.data ?? null, error: r.error ?? null, count: r.count ?? null });
          }
          return (...args: unknown[]) => {
            metodos.push(prop);
            chamadas.push({ tabela, metodo: prop, args });
            return cadeia;
          };
        },
      },
    );
    return cadeia;
  };
  // rpc("nome", args): responde pela chave "rpc:nome" e registra a chamada na tabela "rpc:nome".
  const rpc = async (nome: string, args?: unknown) => {
    const chave = `rpc:${nome}`;
    chamadas.push({ tabela: chave, metodo: "rpc", args: [args] });
    const config = respostas[chave];
    const r = (typeof config === "function" ? config(["rpc"]) : config) ?? {};
    return { data: r.data ?? null, error: r.error ?? null };
  };
  return { cliente: { from, rpc } as never, chamadas };
}

export const gravou = (chamadas: Chamada[], tabela: string, metodo: string) =>
  chamadas.filter((c) => c.tabela === tabela && c.metodo === metodo);
