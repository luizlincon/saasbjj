import { describe, expect, it } from "vitest";
import {
  AcademiaDivergenteError,
  AcademiaSomenteLeituraError,
  SemAcademiaError,
  academiaDoContexto,
  comAcademia,
  criarClienteEscopado,
  exigirAcademiaDoContexto,
} from "./tenant.server";

/** Construtor de consulta falso: registra a cadeia de chamadas e devolve a si mesmo. */
function falso() {
  const registro: { tabela: string; chamadas: [string, unknown[]][] }[] = [];
  const from = (tabela: string) => {
    const item = { tabela, chamadas: [] as [string, unknown[]][] };
    registro.push(item);
    const cadeia: Record<string, unknown> = {};
    for (const m of ["select", "insert", "update", "delete", "upsert", "eq", "limit", "maybeSingle"]) {
      cadeia[m] = (...args: unknown[]) => {
        item.chamadas.push([m, args]);
        return cadeia;
      };
    }
    return cadeia;
  };
  const rpc = (...args: unknown[]) => ({ rpc: args });
  return { cliente: criarClienteEscopado({ from, rpc, auth: { admin: "x" } }), registro };
}

const A = "aaaaaaaa-0000-0000-0000-000000000001";
const B = "bbbbbbbb-0000-0000-0000-000000000002";

describe("contexto de academia", () => {
  it("só existe dentro de comAcademia e some fora", () => {
    expect(academiaDoContexto()).toBeNull();
    comAcademia(A, () => expect(academiaDoContexto()).toBe(A));
    expect(academiaDoContexto()).toBeNull();
  });

  it("atravessa await e não vaza entre contextos concorrentes", async () => {
    const ler = async (id: string) =>
      comAcademia(id, async () => {
        await new Promise((r) => setTimeout(r, id === A ? 15 : 1));
        return academiaDoContexto();
      });
    expect(await Promise.all([ler(A), ler(B)])).toEqual([A, B]);
  });

  it("exigirAcademiaDoContexto lança sem contexto", () => {
    expect(() => exigirAcademiaDoContexto("x")).toThrow(SemAcademiaError);
    comAcademia(A, () => expect(exigirAcademiaDoContexto()).toBe(A));
  });
});

describe("cliente escopado", () => {
  it("select, update e delete ganham .eq(academia_id)", () => {
    const { cliente, registro } = falso();
    comAcademia(A, () => {
      (cliente as any).from("students").select("id");
      (cliente as any).from("students").update({ nome: "x" });
      (cliente as any).from("students").delete();
    });
    for (const r of registro) {
      expect(r.chamadas.at(-1)).toEqual(["eq", ["academia_id", A]]);
    }
  });

  it("filtros do chamador continuam valendo, depois do filtro da academia", () => {
    const { cliente, registro } = falso();
    comAcademia(A, () => (cliente as any).from("charges").select("id").eq("status", "pendente"));
    expect(registro[0]!.chamadas.map(([m]) => m)).toEqual(["select", "eq", "eq"]);
    expect(registro[0]!.chamadas[1]).toEqual(["eq", ["academia_id", A]]);
  });

  it("insert e upsert gravam academia_id (objeto e lista), preservando as opções", () => {
    const { cliente, registro } = falso();
    comAcademia(A, () => {
      (cliente as any).from("charges").insert({ amount: 10 });
      (cliente as any).from("charges").insert([{ amount: 1 }, { amount: 2 }]);
      (cliente as any).from("loja_config").upsert({ id: true }, { onConflict: "academia_id,id" });
    });
    expect(registro[0]!.chamadas[0]).toEqual(["insert", [{ amount: 10, academia_id: A }]]);
    expect(registro[1]!.chamadas[0]).toEqual(["insert", [[{ amount: 1, academia_id: A }, { amount: 2, academia_id: A }]]]);
    expect(registro[2]!.chamadas[0]).toEqual(["upsert", [{ id: true, academia_id: A }, { onConflict: "academia_id,id" }]]);
  });

  it("recusa insert com academia_id de OUTRA academia", () => {
    const { cliente } = falso();
    comAcademia(A, () => {
      expect(() => (cliente as any).from("charges").insert({ amount: 1, academia_id: B })).toThrow(AcademiaDivergenteError);
      expect(() => (cliente as any).from("charges").insert({ amount: 1, academia_id: A })).not.toThrow();
    });
  });

  it("sem contexto, tabela escopada FALHA (não vaza)", () => {
    const { cliente } = falso();
    expect(() => (cliente as any).from("students")).toThrow(SemAcademiaError);
  });

  it("tabelas do cadastro de academias e papéis passam sem contexto e sem filtro", () => {
    const { cliente, registro } = falso();
    for (const t of ["academias", "academia_membros", "saas_donos", "user_roles", "admin_bootstrap"]) {
      (cliente as any).from(t).select("*");
    }
    expect(registro.every((r) => r.chamadas.length === 1)).toBe(true);
  });

  it("rpc e auth passam direto", () => {
    const { cliente } = falso();
    expect((cliente as any).rpc("creditar_gas", 1)).toEqual({ rpc: ["creditar_gas", 1] });
    expect((cliente as any).auth.admin).toBe("x");
  });
});

describe("modo somente leitura (assinatura pendente)", () => {
  it("recusa insert/update/delete/upsert mas deixa ler", () => {
    const { cliente } = falso();
    comAcademia(
      A,
      () => {
        expect(() => (cliente.from("students") as unknown as Record<string, (x: unknown) => unknown>)["select"]!("id")).not.toThrow();
        for (const m of ["insert", "update", "delete", "upsert"] as const) {
          expect(() => (cliente.from("students") as unknown as Record<string, (x: unknown) => unknown>)[m]!({ x: 1 })).toThrow(AcademiaSomenteLeituraError);
        }
      },
      { somenteLeitura: true },
    );
  });
  it("sem a flag grava normalmente", () => {
    const { cliente } = falso();
    comAcademia(A, () => expect(() => (cliente.from("students") as unknown as Record<string, (x: unknown) => unknown>)["insert"]!({ x: 1 })).not.toThrow());
  });
});

describe("somente leitura além do from() (P0)", () => {
  function clienteCompleto() {
    const chamadas: string[] = [];
    const bruto = {
      from: (tabela: string) => {
        const cadeia: Record<string, unknown> = {};
        for (const m of ["select", "insert", "update", "delete", "upsert", "eq"]) cadeia[m] = () => { chamadas.push(`${tabela}.${m}`); return cadeia; };
        return cadeia;
      },
      rpc: (nome: string) => { chamadas.push(`rpc:${nome}`); return { ok: true }; },
      auth: { admin: { getUserById: () => "u", updateUserById: () => "x", createUser: () => "y" } },
      storage: { from: (bucket: string) => ({ download: () => "d", upload: () => "u", remove: () => "r" }) },
    };
    return { cliente: criarClienteEscopado(bruto) as any, chamadas };
  }

  it("rpc mutante e desconhecida recusadas; rpc de leitura passa", () => {
    const { cliente } = clienteCompleto();
    comAcademia(A, () => {
      expect(() => cliente.rpc("ajustar_gas", {})).toThrow(AcademiaSomenteLeituraError);
      expect(() => cliente.rpc("funcao_nova_qualquer", {})).toThrow(AcademiaSomenteLeituraError);
      expect(cliente.rpc("is_admin")).toEqual({ ok: true });
    }, { somenteLeitura: true });
  });

  it("auth.admin que escreve recusado; leitura passa", () => {
    const { cliente } = clienteCompleto();
    comAcademia(A, () => {
      expect(cliente.auth.admin.getUserById()).toBe("u");
      expect(() => cliente.auth.admin.updateUserById()).toThrow(AcademiaSomenteLeituraError);
      expect(() => cliente.auth.admin.createUser()).toThrow(AcademiaSomenteLeituraError);
    }, { somenteLeitura: true });
  });

  it("storage upload/remove recusados; download passa", () => {
    const { cliente } = clienteCompleto();
    comAcademia(A, () => {
      expect(cliente.storage.from("fotos").download()).toBe("d");
      expect(() => cliente.storage.from("fotos").upload()).toThrow(AcademiaSomenteLeituraError);
      expect(() => cliente.storage.from("fotos").remove()).toThrow(AcademiaSomenteLeituraError);
    }, { somenteLeitura: true });
  });

  it("escrita em tabela sem academia recusada; leitura passa", () => {
    const { cliente } = clienteCompleto();
    comAcademia(A, () => {
      expect(() => cliente.from("user_roles").select("*")).not.toThrow();
      expect(() => cliente.from("user_roles").insert({})).toThrow(AcademiaSomenteLeituraError);
      expect(() => cliente.from("academias").update({})).toThrow(AcademiaSomenteLeituraError);
    }, { somenteLeitura: true });
  });

  it("update não pode trocar academia_id", () => {
    const { cliente } = clienteCompleto();
    comAcademia(A, () => {
      expect(() => cliente.from("students").update({ academia_id: B })).toThrow(AcademiaDivergenteError);
      expect(() => cliente.from("students").update({ academia_id: null })).toThrow(AcademiaDivergenteError);
      expect(() => cliente.from("students").update({ academia_id: A, nome: "x" })).not.toThrow();
      expect(() => cliente.from("students").update({ nome: "x" })).not.toThrow();
    });
  });
});
