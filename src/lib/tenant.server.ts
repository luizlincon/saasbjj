// Server-only. Contexto de academia (multi-tenant) para o cliente de serviço.
//
// O service role IGNORA a RLS. Para nenhuma consulta do servidor enxergar ou gravar na academia errada, o
// `supabaseAdmin` exportado por `client.server.ts` é este cliente ESCOPADO: toda consulta (`select`, `update`,
// `delete`) ganha `.eq("academia_id", <academia do contexto>)` e todo `insert`/`upsert` grava `academia_id` do
// contexto. Sem contexto, FALHA (nunca cai numa academia "padrão" em silêncio).
//
// O contexto vem de `comAcademia(id, fn)` (AsyncLocalStorage): o middleware de requisição o define a partir do usuário
// logado (ou do endereço da academia, em páginas públicas); webhooks e o timer o definem a partir do registro que tratam.
import { AsyncLocalStorage } from "node:async_hooks";

interface Contexto {
  academiaId: string;
  /** Conta suspensa/cancelada/trial vencido: o cliente escopado recusa escrita (a leitura continua). */
  somenteLeitura?: boolean;
}

export class AcademiaSomenteLeituraError extends Error {
  readonly statusCode = 402;
  constructor(tabela: string) {
    super(`A conta da academia está em modo somente leitura (assinatura pendente): não é possível gravar em "${tabela}".`);
    this.name = "AcademiaSomenteLeituraError";
  }
}

const armazenamento = new AsyncLocalStorage<Contexto>();

/** Tabelas sem `academia_id` (o cadastro de academias, os papéis do usuário e o bootstrap do 1º admin). */
export const TABELAS_SEM_ACADEMIA: ReadonlySet<string> = new Set([
  "academias",
  "academia_membros",
  "saas_donos",
  "user_roles",
  "admin_bootstrap",
]);

export class SemAcademiaError extends Error {
  constructor(tabela: string) {
    super(
      `Consulta à tabela "${tabela}" sem academia no contexto. Use comAcademia(...) (webhooks/timer) ou chame por uma ` +
        `requisição autenticada/pública com academia definida.`,
    );
    this.name = "SemAcademiaError";
  }
}

export class AcademiaDivergenteError extends Error {
  constructor(tabela: string) {
    super(`Insert em "${tabela}" com academia_id diferente da academia do contexto.`);
    this.name = "AcademiaDivergenteError";
  }
}

/** Roda `fn` com a academia definida (e tudo que ela chamar de forma assíncrona). */
export function comAcademia<T>(academiaId: string, fn: () => T, opcoes: { somenteLeitura?: boolean } = {}): T {
  return armazenamento.run({ academiaId, ...(opcoes.somenteLeitura ? { somenteLeitura: true } : {}) }, fn);
}

export function academiaDoContexto(): string | null {
  return armazenamento.getStore()?.academiaId ?? null;
}

/** Id da academia do contexto, ou lança. Para código que precisa do id em si (ex.: filtros fora do `from`). */
export function exigirAcademiaDoContexto(rotulo = "operação"): string {
  const id = academiaDoContexto();
  if (!id) throw new SemAcademiaError(rotulo);
  return id;
}

const COLUNA = "academia_id";

function injetar(tabela: string, linhas: unknown, academiaId: string): unknown {
  const um = (linha: unknown) => {
    if (linha === null || typeof linha !== "object" || Array.isArray(linha)) return linha;
    const atual = (linha as Record<string, unknown>)[COLUNA];
    if (atual !== undefined && atual !== null && atual !== academiaId) throw new AcademiaDivergenteError(tabela);
    return { ...(linha as Record<string, unknown>), [COLUNA]: academiaId };
  };
  return Array.isArray(linhas) ? linhas.map(um) : um(linhas);
}

type Builder = Record<string, unknown>;

/** Cliente com `from()` escopado pela academia do contexto; todo o resto (`rpc`, `auth`, `storage`) passa direto. */
export function criarClienteEscopado<C extends object>(bruto: C): C {
  return new Proxy(bruto, {
    get(alvo, prop, receptor) {
      const valor = Reflect.get(alvo, prop, alvo);
      if (prop !== "from" || typeof valor !== "function") return typeof valor === "function" ? valor.bind(alvo) : valor;

      return (tabela: string) => {
        const qb = (valor as (t: string) => Builder).call(alvo, tabela);
        if (TABELAS_SEM_ACADEMIA.has(tabela)) return qb;
        const academiaId = academiaDoContexto();
        if (!academiaId) throw new SemAcademiaError(tabela);

        return new Proxy(qb, {
          get(b, metodo) {
            const f = b[metodo as string];
            if (typeof f !== "function") return f;
            if (armazenamento.getStore()?.somenteLeitura && (metodo === "insert" || metodo === "update" || metodo === "delete" || metodo === "upsert")) {
              throw new AcademiaSomenteLeituraError(tabela);
            }
            if (metodo === "select" || metodo === "update" || metodo === "delete") {
              return (...args: unknown[]) => (f as (...a: unknown[]) => { eq: (c: string, v: string) => unknown }).apply(b, args).eq(COLUNA, academiaId);
            }
            if (metodo === "insert" || metodo === "upsert") {
              return (linhas: unknown, ...resto: unknown[]) => (f as (...a: unknown[]) => unknown).call(b, injetar(tabela, linhas, academiaId), ...resto);
            }
            return f.bind(b);
          },
        });
      };
    },
  }) as C;
}

/** SÓ para testes: define a academia do contexto atual sem callback (vale até o fim do arquivo de teste). */
export function definirAcademiaParaTeste(academiaId: string): void {
  armazenamento.enterWith({ academiaId });
}
