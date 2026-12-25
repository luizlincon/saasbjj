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

/** RPCs de leitura permitidas em modo somente leitura. Qualquer outra (conhecida mutante ou desconhecida) é recusada: falhar fechado. */
export const RPCS_DE_LEITURA: ReadonlySet<string> = new Set([
  "is_admin",
  "is_admin_master",
  "admin_exists",
  "admin_list_users",
  "tem_permissao",
  "usuario_tem_permissao",
  "academia_atual",
  "eh_dono_saas",
  "academia_pode_escrever",
  "can_view_student",
  "has_role",
  "current_teacher_id",
  "afiliado_cliques_resumo",
  "quest_auditoria_geral",
  "consortium_cotas_aptas",
  "identify_person",
]);

const METODOS_DE_ESCRITA = new Set(["insert", "update", "delete", "upsert"]);
const AUTH_ADMIN_DE_LEITURA = new Set(["getUserById", "listUsers"]);
const STORAGE_DE_LEITURA = new Set(["download", "list", "createSignedUrl", "createSignedUrls", "getPublicUrl", "info", "exists"]);

const somenteLeitura = () => armazenamento.getStore()?.somenteLeitura === true;

function recusarSeSomenteLeitura(rotulo: string): void {
  if (somenteLeitura()) throw new AcademiaSomenteLeituraError(rotulo);
}

/** Update não pode mover a linha para outra academia (o filtro escopa a linha, o payload não pode trocar o dono). */
function validarPayloadDeUpdate(tabela: string, payload: unknown, academiaId: string): void {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return;
  const atual = (payload as Record<string, unknown>)[COLUNA];
  if (atual !== undefined && atual !== academiaId) throw new AcademiaDivergenteError(tabela);
}

/**
 * Cliente escopado pela academia do contexto. Em modo somente leitura (conta suspensa), além do `from()`:
 * RPC mutante/desconhecida, `auth.admin` que escreve, upload/remoção no storage e escrita nas tabelas sem
 * academia também são recusados — antes passavam direto e furavam a suspensão dentro do servidor.
 */
export function criarClienteEscopado<C extends object>(bruto: C): C {
  return new Proxy(bruto, {
    get(alvo, prop, receptor) {
      const valor = Reflect.get(alvo, prop, alvo);
      if (prop === "rpc" && typeof valor === "function") {
        return (nome: string, ...args: unknown[]) => {
          if (somenteLeitura() && !RPCS_DE_LEITURA.has(nome)) throw new AcademiaSomenteLeituraError(`rpc:${nome}`);
          return (valor as (...a: unknown[]) => unknown).call(alvo, nome, ...args);
        };
      }
      if (prop === "auth" && valor !== null && typeof valor === "object") {
        const auth = valor as Record<string, unknown>;
        const admin = auth["admin"];
        if (admin === null || typeof admin !== "object") return valor;
        const adminEscopado = new Proxy(admin as object, {
          get(a, metodo) {
            const f = Reflect.get(a, metodo, a);
            if (typeof f !== "function") return f;
            return (...args: unknown[]) => {
              if (somenteLeitura() && !AUTH_ADMIN_DE_LEITURA.has(String(metodo))) {
                throw new AcademiaSomenteLeituraError(`auth.admin.${String(metodo)}`);
              }
              return (f as (...x: unknown[]) => unknown).apply(a, args);
            };
          },
        });
        return new Proxy(auth, {
          get(a, chave) {
            if (chave === "admin") return adminEscopado;
            const v = Reflect.get(a, chave, a);
            return typeof v === "function" ? (v as (...x: unknown[]) => unknown).bind(a) : v;
          },
        });
      }
      if (prop === "storage" && valor !== null && typeof valor === "object") {
        const storage = valor as Record<string, unknown>;
        return new Proxy(storage, {
          get(st, chave) {
            const v = Reflect.get(st, chave, st);
            if (chave !== "from" || typeof v !== "function") return typeof v === "function" ? (v as (...x: unknown[]) => unknown).bind(st) : v;
            return (bucket: string) => {
              const api = (v as (b: string) => Record<string, unknown>).call(st, bucket);
              return new Proxy(api, {
                get(b, metodo) {
                  const f = Reflect.get(b, metodo, b);
                  if (typeof f !== "function") return f;
                  return (...args: unknown[]) => {
                    if (somenteLeitura() && !STORAGE_DE_LEITURA.has(String(metodo))) {
                      throw new AcademiaSomenteLeituraError(`storage:${bucket}.${String(metodo)}`);
                    }
                    return (f as (...x: unknown[]) => unknown).apply(b, args);
                  };
                },
              });
            };
          },
        });
      }
      if (prop !== "from" || typeof valor !== "function") return typeof valor === "function" ? valor.bind(alvo) : valor;

      return (tabela: string) => {
        const qb = (valor as (t: string) => Builder).call(alvo, tabela);
        if (TABELAS_SEM_ACADEMIA.has(tabela)) {
          if (!somenteLeitura()) return qb;
          return new Proxy(qb, {
            get(b, metodo) {
              const f = b[metodo as string];
              if (typeof f !== "function") return f;
              if (METODOS_DE_ESCRITA.has(String(metodo))) throw new AcademiaSomenteLeituraError(tabela);
              return f.bind(b);
            },
          });
        }
        const academiaId = academiaDoContexto();
        if (!academiaId) throw new SemAcademiaError(tabela);

        return new Proxy(qb, {
          get(b, metodo) {
            const f = b[metodo as string];
            if (typeof f !== "function") return f;
            if (armazenamento.getStore()?.somenteLeitura && (metodo === "insert" || metodo === "update" || metodo === "delete" || metodo === "upsert")) {
              throw new AcademiaSomenteLeituraError(tabela);
            }
            if (metodo === "update") {
              return (payload: unknown, ...args: unknown[]) => {
                validarPayloadDeUpdate(tabela, payload, academiaId);
                return (f as (...a: unknown[]) => { eq: (c: string, v: string) => unknown }).apply(b, [payload, ...args]).eq(COLUNA, academiaId);
              };
            }
            if (metodo === "select" || metodo === "delete") {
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
