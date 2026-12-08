/**
 * Supabase em memória, COM ESTADO, para simulações longas (ao contrário de `fakeSupabase`, que devolve sempre a mesma
 * resposta). Entende o que os serviços usam: select, eq/neq/is/in/lt/lte/gt/gte/not, order, limit, range,
 * maybeSingle/single, insert, update, upsert (onConflict + ignoreDuplicates) e delete.
 *
 * - Colunas com ponto (`enrollments.status`) percorrem o objeto aninhado (os "embeds" ficam guardados na própria linha).
 * - `unico` define restrições de unicidade (erro 23505 como no Postgres).
 * - `aoInserir` deixa o teste completar a linha como o banco faria (defaults, ligações).
 */

export type Linha = Record<string, any>;
export type Tabelas = Record<string, Linha[]>;

export interface OpcoesMem {
  /** Unicidade por colunas; `onde` torna o índice parcial (como `WHERE status <> 'cancelado'` no Postgres). */
  unico?: Record<string, Array<string[] | { cols: string[]; onde: (l: Linha) => boolean }>>;
  aoInserir?: (tabela: string, linha: Linha, bd: Tabelas) => void;
  /** Depois de cada linha atualizada (para imitar gatilhos do banco). */
  aoAtualizar?: (tabela: string, linha: Linha, bd: Tabelas) => void;
  /** Funções (`rpc`) simuladas por nome; sem a função, responde como o PostgREST (PGRST202). */
  rpc?: Record<string, (args: any, bd: Tabelas) => any>;
}

type Filtro = (l: Linha) => boolean;

const pegar = (l: Linha, caminho: string): any => caminho.split(".").reduce((v: any, k) => (v == null ? undefined : v[k]), l);
const nulo = (v: any) => (v === undefined ? null : v);

let contador = 0;
const novoId = () => `00000000-0000-4000-8000-${String(++contador).padStart(12, "0")}`;

export function memSupabase(bd: Tabelas, opcoes: OpcoesMem = {}) {
  const indices = new Map<string, { tamanho: number; origem: Linha[]; mapa: Map<string, Linha[]> }>();
  const from = (tabela: string) => {
    bd[tabela] ??= [];
    const filtros: Filtro[] = [];
    let ordem: { col: string; asc: boolean } | null = null;
    let limite: number | null = null;
    let intervalo: [number, number] | null = null;
    let operacao: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let carga: any = null;
    let opcoesUpsert: { onConflict?: string; ignoreDuplicates?: boolean } = {};
    let unica: "single" | "maybe" | null = null;
    let devolver = false;

    const igualdades: Array<[string, any]> = [];
    // Índice por coluna (só para tabelas grandes e consulta "coluna = valor"): simulações de anos viram segundos em vez de minutos.
    const filtrar = () => {
      const todas = bd[tabela]!;
      const [col, val] = igualdades[0] ?? [];
      if (col && todas.length > 300 && !col.includes(".")) {
        const chave = tabela + "|" + col;
        let idx = indices.get(chave);
        if (!idx || idx.tamanho !== todas.length || idx.origem !== todas) {
          const mapa = new Map<string, Linha[]>();
          for (const l of todas) {
            const k = String(nulo(l[col]));
            const arr = mapa.get(k);
            if (arr) arr.push(l); else mapa.set(k, [l]);
          }
          idx = { tamanho: todas.length, origem: todas, mapa };
          indices.set(chave, idx);
        }
        return (idx.mapa.get(String(nulo(val))) ?? []).filter((l) => filtros.every((f) => f(l)));
      }
      return todas.filter((l) => filtros.every((f) => f(l)));
    };
    const ordenar = (rows: Linha[]) => {
      if (!ordem) return rows;
      const { col, asc } = ordem;
      return [...rows].sort((a, b) => {
        const x = pegar(a, col);
        const y = pegar(b, col);
        return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1);
      });
    };
    const viola = (linha: Linha, ignorar?: Linha): string | null => {
      for (const regra of opcoes.unico?.[tabela] ?? []) {
        const cols = Array.isArray(regra) ? regra : regra.cols;
        const onde = Array.isArray(regra) ? () => true : regra.onde;
        if (!onde(linha)) continue;
        const chave = cols.map((c) => String(nulo(linha[c])));
        if (cols.some((c) => linha[c] == null)) continue;
        if (bd[tabela]!.some((o) => o !== ignorar && onde(o) && cols.every((c, i) => String(nulo(o[c])) === chave[i]))) return cols.join(",");
      }
      return null;
    };

    const executar = (): { data: any; error: any } => {
      if (operacao === "select") {
        let rows = ordenar(filtrar());
        if (intervalo) rows = rows.slice(intervalo[0], intervalo[1] + 1);
        else if (limite !== null) rows = rows.slice(0, limite);
        return resposta(rows);
      }
      if (operacao === "insert") {
        const lista: Linha[] = Array.isArray(carga) ? carga : [carga];
        const feitas: Linha[] = [];
        for (const original of lista) {
          const linha = { id: novoId(), ...original };
          const conflito = viola(linha);
          if (conflito) return { data: null, error: { code: "23505", message: `duplicate key (${conflito})` } };
          opcoes.aoInserir?.(tabela, linha, bd);
          bd[tabela]!.push(linha);
          feitas.push(linha);
        }
        return resposta(devolver ? feitas : null, feitas);
      }
      if (operacao === "upsert") {
        const lista: Linha[] = Array.isArray(carga) ? carga : [carga];
        const feitas: Linha[] = [];
        const col = opcoesUpsert.onConflict ?? "id";
        for (const original of lista) {
          const existente = bd[tabela]!.find((o) => o[col] !== undefined && o[col] === original[col]);
          if (existente) {
            if (!opcoesUpsert.ignoreDuplicates) {
              Object.assign(existente, original);
              feitas.push(existente);
            }
            continue;
          }
          const linha = { id: novoId(), ...original };
          opcoes.aoInserir?.(tabela, linha, bd);
          bd[tabela]!.push(linha);
          feitas.push(linha);
        }
        return resposta(devolver ? feitas : null, feitas);
      }
      if (operacao === "update") {
        const alvo = filtrar();
        for (const l of alvo) {
          Object.assign(l, carga);
          opcoes.aoAtualizar?.(tabela, l, bd);
        }
        return resposta(devolver ? alvo : null, alvo);
      }
      const alvo = filtrar();
      bd[tabela] = bd[tabela]!.filter((l) => !alvo.includes(l));
      return resposta(devolver ? alvo : null, alvo);
    };

    const resposta = (rows: Linha[] | null, afetadas?: Linha[]) => {
      if (unica) {
        const base = rows ?? afetadas ?? [];
        if (base.length === 0) return unica === "single" ? { data: null, error: { code: "PGRST116", message: "0 linhas" } } : { data: null, error: null };
        return { data: base[0], error: null };
      }
      return { data: rows, error: null };
    };

    const cadeia: any = new Proxy(
      {},
      {
        get(_a, prop: string) {
          if (prop === "then") return (ok: (v: any) => void) => ok(executar());
          return (...a: any[]) => {
            switch (prop) {
              case "select":
                if (operacao !== "select") devolver = true;
                break;
              case "eq": filtros.push((l) => nulo(pegar(l, a[0])) === nulo(a[1])); igualdades.push([a[0], a[1]]); break;
              case "neq": filtros.push((l) => nulo(pegar(l, a[0])) !== nulo(a[1])); break;
              case "is": filtros.push((l) => nulo(pegar(l, a[0])) === nulo(a[1])); break;
              case "in": filtros.push((l) => (a[1] as any[]).includes(pegar(l, a[0]))); break;
              case "lt": filtros.push((l) => pegar(l, a[0]) < a[1]); break;
              case "lte": filtros.push((l) => pegar(l, a[0]) <= a[1]); break;
              case "gt": filtros.push((l) => pegar(l, a[0]) > a[1]); break;
              case "gte": filtros.push((l) => pegar(l, a[0]) >= a[1]); break;
              case "not":
                if (a[1] === "in") {
                  const lista = String(a[2]).replace(/[()]/g, "").split(",");
                  filtros.push((l) => !lista.includes(String(pegar(l, a[0]))));
                } else if (a[1] === "is") filtros.push((l) => nulo(pegar(l, a[0])) !== nulo(a[2]));
                break;
              case "order": ordem = { col: a[0], asc: a[1]?.ascending !== false }; break;
              case "limit": limite = a[0]; break;
              case "range": intervalo = [a[0], a[1]]; break;
              case "maybeSingle": unica = "maybe"; break;
              case "single": unica = "single"; break;
              case "insert": operacao = "insert"; carga = a[0]; break;
              case "update": operacao = "update"; carga = a[0]; break;
              case "upsert": operacao = "upsert"; carga = a[0]; opcoesUpsert = a[1] ?? {}; break;
              case "delete": operacao = "delete"; break;
              default: break;
            }
            return cadeia;
          };
        },
      },
    );
    return cadeia;
  };
  const rpc = async (nome: string, args: any) => {
    const f = opcoes.rpc?.[nome];
    return f ? { data: f(args, bd), error: null } : { data: null, error: { code: "PGRST202", message: "função inexistente" } };
  };
  return { cliente: { from, rpc } as never, bd };
}
