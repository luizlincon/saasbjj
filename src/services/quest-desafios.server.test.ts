import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { aprovarDesafio, concluirDesafio, desafioDoAluno, gerarDesafiosEAvisar, type ConfigDoQuest } from "./quest-desafios.server";

const AGORA = new Date("2026-12-04T15:00:00Z"); // sexta, 12:00 em Brasília
const kid = { id: "k1", full_name: "Pedro Souza", belt: "cinza", degree: 2, created_at: "2025-01-01", birth_date: "2016-05-10" };
const CONFIG: ConfigDoQuest = { ativo: true, diasSemana: [2, 5], gasPorDesafio: 3, maxTentativas: 5, bloqueioMinutos: 15 };
const configRow = { ativo: true, dias_semana: [2, 5], gas_por_desafio: 3, max_tentativas: 5, bloqueio_minutos: 15 };

/** Banco falso da família do Pedro: um desafio dele em `status`, um responsável com telefone (61) 98888-1111. */
function mundo(opcoes: { status?: string; data?: string; erros?: number; telefone?: string | null; venceu?: boolean; dono?: string } = {}) {
  return fakeSupabase({
    students: { data: [kid] },
    guardians: { data: [] },
    quest_desafios: { data: { id: "d1", student_id: opcoes.dono ?? "k1", data: opcoes.data ?? "2026-12-04", status: opcoes.status ?? "concluido", tarefa_id: "t1" } },
    quest_config: { data: configRow },
    quest_aprovacoes: (m) => (m.includes("insert") ? { data: { id: "t1" } } : { data: Array.from({ length: opcoes.erros ?? 0 }, (_, i) => ({ id: `e${i}` })) }),
    guardian_students: { data: [{ guardians: { phone: opcoes.telefone === undefined ? "(61) 98888-1111" : opcoes.telefone } }] },
    quest_tarefas: { data: { gas: null } },
    "rpc:aprovar_desafio": { data: opcoes.venceu ?? true },
  });
}
const aprovar = (f: ReturnType<typeof mundo>, token: string) => aprovarDesafio({ supabase: f.cliente, userId: "u1", desafioId: "d1", token, agora: AGORA });

describe("aprovarDesafio (TOKEN = 4 últimos dígitos do telefone do responsável)", () => {
  it("TOKEN certo: aprova, credita os GÁS da configuração e registra", async () => {
    const f = mundo();
    expect(await aprovar(f, "1111")).toEqual({ ok: true, gas: 3 });
    expect(f.chamadas.find((c) => c.metodo === "rpc")).toMatchObject({ tabela: "rpc:aprovar_desafio", args: [{ _desafio: "d1", _gas: 3 }] });
    // A tentativa é gravada ANTES da conferência (como erro) e só vira "aprovado" depois que o TOKEN confere.
    expect(gravou(f.chamadas, "quest_aprovacoes", "insert")[0]!.args[0]).toMatchObject({ resultado: "token_errado", student_id: "k1" });
    expect(gravou(f.chamadas, "quest_aprovacoes", "update")[0]!.args[0]).toEqual({ resultado: "aprovado" });
  });

  it("TOKEN errado: não credita, registra o erro e diz quantas tentativas restam (sem revelar dígitos)", async () => {
    const f = mundo({ erros: 2 }); // 1 erro anterior + esta própria tentativa, já gravada
    const r = await aprovar(f, "9999");
    expect(r).toEqual({ ok: false, motivo: "token_invalido", restantes: 3 });
    expect(JSON.stringify(r)).not.toContain("1111");
    expect(f.chamadas.some((c) => c.metodo === "rpc")).toBe(false);
    expect(gravou(f.chamadas, "quest_aprovacoes", "insert")[0]!.args[0]).toMatchObject({ resultado: "token_errado" });
    expect(gravou(f.chamadas, "quest_aprovacoes", "update")).toHaveLength(0); // continua contando como erro
  });

  it("5 erros na janela bloqueiam: nem o TOKEN certo passa", async () => {
    const f = mundo({ erros: 6 }); // 5 erros anteriores + esta tentativa
    expect(await aprovar(f, "1111")).toEqual({ ok: false, motivo: "bloqueado" });
    expect(f.chamadas.some((c) => c.metodo === "rpc")).toBe(false);
    expect(gravou(f.chamadas, "quest_aprovacoes", "update")[0]!.args[0]).toEqual({ resultado: "bloqueado" });
  });

  it("a janela de erros usa o `bloqueioMinutos` da configuração", async () => {
    const f = mundo();
    await aprovar(f, "1111");
    const gte = f.chamadas.find((c) => c.tabela === "quest_aprovacoes" && c.metodo === "gte")!;
    expect(gte.args[0]).toBe("created_at");
    expect(new Date(String(gte.args[1])).getTime()).toBe(AGORA.getTime() - 15 * 60_000);
  });

  it("responsável sem telefone: não há TOKEN possível", async () => {
    const f = mundo({ telefone: null });
    expect(await aprovar(f, "1111")).toEqual({ ok: false, motivo: "sem_telefone" });
    expect(f.chamadas.some((c) => c.metodo === "rpc")).toBe(false);
  });

  it("recompensa uma vez só: se a função do banco diz que outra chamada já aprovou, não credita nem registra aprovação", async () => {
    const f = mundo({ venceu: false });
    expect(await aprovar(f, "1111")).toEqual({ ok: false, motivo: "ja_aprovado" });
    expect(gravou(f.chamadas, "quest_aprovacoes", "insert")).toHaveLength(1); // a tentativa foi gravada antes da conferência
  });

  it("estados que não aprovam: já aprovado, ainda pendente, vencido", async () => {
    expect(await aprovar(mundo({ status: "aprovado" }), "1111")).toEqual({ ok: false, motivo: "ja_aprovado" });
    expect(await aprovar(mundo({ status: "pendente" }), "1111")).toEqual({ ok: false, motivo: "nao_concluido" });
    expect(await aprovar(mundo({ data: "2026-11-30" }), "1111")).toEqual({ ok: false, motivo: "expirado" });
  });

  it("desafio de outra família: recusa com a mesma mensagem de 'não existe'", async () => {
    await expect(aprovar(mundo({ dono: "outra-crianca" }), "1111")).rejects.toThrow("Desafio não encontrado.");
  });
});

describe("concluirDesafio", () => {
  it("pendente vira concluído, só se ainda estiver pendente", async () => {
    const f = mundo({ status: "pendente" });
    expect(await concluirDesafio({ supabase: f.cliente, userId: "u1", desafioId: "d1", agora: AGORA })).toEqual({ status: "concluido" });
    const eqs = f.chamadas.filter((c) => c.tabela === "quest_desafios" && c.metodo === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["status", "pendente"]);
    expect(gravou(f.chamadas, "quest_desafios", "update")[0]!.args[0]).toMatchObject({ status: "concluido" });
  });
  it("repetir não muda nada", async () => {
    const f = mundo({ status: "concluido" });
    expect(await concluirDesafio({ supabase: f.cliente, userId: "u1", desafioId: "d1", agora: AGORA })).toEqual({ status: "concluido" });
    expect(gravou(f.chamadas, "quest_desafios", "update")).toHaveLength(0);
  });
  it("de outra família: recusa", async () => {
    await expect(concluirDesafio({ supabase: mundo({ dono: "x" }).cliente, userId: "u1", desafioId: "d1", agora: AGORA })).rejects.toThrow("Desafio não encontrado.");
  });
});

describe("desafioDoAluno", () => {
  it("adulto ou recurso desligado/ausente: nada", async () => {
    const f = fakeSupabase({});
    expect(await desafioDoAluno({ supabase: f.cliente, studentId: "a1", birthDate: "1990-01-01", hoje: "2026-12-04", config: CONFIG })).toBeNull();
    expect(await desafioDoAluno({ supabase: f.cliente, studentId: "k1", birthDate: kid.birth_date, hoje: "2026-12-04", config: null })).toBeNull();
    expect(await desafioDoAluno({ supabase: f.cliente, studentId: "k1", birthDate: kid.birth_date, hoje: "2026-12-04", config: { ...CONFIG, ativo: false } })).toBeNull();
  });

  it("devolve o desafio aberto com tarefa, GÁS e se há TOKEN possível; nunca o telefone", async () => {
    const f = fakeSupabase({
      quest_desafios: { data: [{ id: "d1", data: "2026-12-04", status: "pendente", gas: 0, quest_tarefas: { titulo: "Arrumar a cama", orientacao: "Estique o lençol.", gas: null } }] },
      guardian_students: { data: [{ guardians: { phone: "(61) 98888-1111" } }] },
      students: { data: null },
    });
    const r = await desafioDoAluno({ supabase: f.cliente, studentId: "k1", birthDate: kid.birth_date, hoje: "2026-12-04", config: CONFIG });
    expect(r).toEqual({ id: "d1", data: "2026-12-04", titulo: "Arrumar a cama", orientacao: "Estique o lençol.", status: "pendente", gas: 3, tokenPossivel: true });
    expect(JSON.stringify(r)).not.toMatch(/1111|98888/);
  });
});

describe("gerarDesafiosEAvisar (timer)", () => {
  it("fora da janela 08–20h ou em dia não programado: não faz nada", async () => {
    const f = fakeSupabase({});
    expect(await gerarDesafiosEAvisar({ supabase: f.cliente, agora: new Date("2026-12-04T03:00:00Z") })).toEqual({ gerados: 0, avisados: 0 });
    const g = fakeSupabase({ quest_config: { data: configRow } });
    expect(await gerarDesafiosEAvisar({ supabase: g.cliente, agora: new Date("2026-12-03T15:00:00Z") })).toEqual({ gerados: 0, avisados: 0 }); // quinta
    expect(g.chamadas.some((c) => c.tabela === "students")).toBe(false);
  });
  it("migration pendente (sem a tabela): não faz nada e não falha", async () => {
    const f = fakeSupabase({ quest_config: { error: { code: "PGRST205" } } });
    expect(await gerarDesafiosEAvisar({ supabase: f.cliente, agora: AGORA })).toEqual({ gerados: 0, avisados: 0 });
  });
});
