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

export interface OpcoesDoFake {
  /** Cada consulta demora esse tempo (ms) para responder: serve para medir o que roda em paralelo. */
  atrasoMs?: number;
}

export function fakeSupabase(respostas: Record<string, RespostaTabela>, opcoes: OpcoesDoFake = {}) {
  let emVoo = 0;
  let maxEmVoo = 0;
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
            const resposta = { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null };
            if (!opcoes.atrasoMs) return (resolve: (v: unknown) => void) => resolve(resposta);
            return (resolve: (v: unknown) => void) => {
              emVoo += 1;
              maxEmVoo = Math.max(maxEmVoo, emVoo);
              setTimeout(() => {
                emVoo -= 1;
                resolve(resposta);
              }, opcoes.atrasoMs);
            };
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
  return { cliente: { from, rpc } as never, chamadas, maxEmVoo: () => maxEmVoo };
}

export const gravou = (chamadas: Chamada[], tabela: string, metodo: string) =>
  chamadas.filter((c) => c.tabela === tabela && c.metodo === metodo);
