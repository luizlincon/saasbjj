import { describe, expect, it } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { atualizarMeuTelefone, meusAvisos, minhasAulas, pagamentosFeitosDoUsuario } from "./aluno-area.server";

const AGORA = new Date("2026-12-10T15:00:00Z");
const aluno = { id: "a1", full_name: "Ana Souza", belt: "azul", degree: 1, created_at: "2026-01-01", birth_date: null };

const turma = (extra: Record<string, unknown> = {}) => ({
  id: "t1",
  name: "Adultos noite",
  weekdays: [1, 3],
  start_time: "19:00:00",
  end_time: "20:30:00",
  teacher_id: "p1",
  active: true,
  ...extra,
});

describe("minhasAulas", () => {
  it("sem aluno vinculado, devolve lista vazia (e não consulta turmas)", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: [] }, guardians: { data: [] } });
    await expect(minhasAulas({ supabase: cliente, userId: "u1", agora: AGORA })).resolves.toEqual([]);
    expect(chamadas.some((c) => c.tabela === "classes")).toBe(false);
  });

  it("monta turmas ativas com professor, presenças recentes e a contagem do mês", async () => {
    const { cliente } = fakeSupabase({
      students: { data: [aluno] },
      guardians: { data: [] },
      class_enrollments: { data: [{ student_id: "a1", class_id: "t1" }, { student_id: "a1", class_id: "t2" }] },
      classes: { data: [turma(), turma({ id: "t2", name: "Antiga", active: false })] },
      teachers_directory: { data: [{ id: "p1", full_name: "Mestre João" }] },
      attendance: {
        data: [
          { id: "p-2", student_id: "a1", class_id: "t1", attended_on: "2026-12-08" },
          { id: "p-1", student_id: "a1", class_id: null, attended_on: "2026-11-30" },
        ],
      },
    });
    const [r] = await minhasAulas({ supabase: cliente, userId: "u1", agora: AGORA });
    expect(r?.nome).toBe("Ana Souza");
    // Turma inativa não aparece.
    expect(r?.turmas.map((t) => t.name)).toEqual(["Adultos noite"]);
    expect(r?.turmas[0]).toMatchObject({ professor: "Mestre João", weekdays: [1, 3], start_time: "19:00:00" });
    expect(r?.presencas).toEqual([
      { id: "p-2", data: "2026-12-08", turma: "Adultos noite" },
      { id: "p-1", data: "2026-11-30", turma: null },
    ]);
    // Só a presença de dezembro conta no mês de 10/12.
    expect(r?.presencasNoMes).toBe(1);
  });

  it("sem nome de professor (visão indisponível), a tela segue e só some o nome", async () => {
    const { cliente } = fakeSupabase({
      students: { data: [aluno] },
      guardians: { data: [] },
      class_enrollments: { data: [{ student_id: "a1", class_id: "t1" }] },
      classes: { data: [turma()] },
      teachers_directory: { error: new Error("sem acesso") },
      attendance: { data: [] },
    });
    const [r] = await minhasAulas({ supabase: cliente, userId: "u1", agora: AGORA });
    expect(r?.turmas[0]?.professor).toBeNull();
  });

  it("falha ao ler presenças sobe como erro (a tela mostra a mensagem, nunca dados errados)", async () => {
    const { cliente } = fakeSupabase({
      students: { data: [aluno] },
      guardians: { data: [] },
      class_enrollments: { data: [] },
      attendance: { error: new Error("falhou") },
    });
    await expect(minhasAulas({ supabase: cliente, userId: "u1", agora: AGORA })).rejects.toThrow("falhou");
  });

  it("o escopo é do usuário: a busca de alunos filtra pelo id dele", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: [] }, guardians: { data: [] } });
    await minhasAulas({ supabase: cliente, userId: "u-logado", agora: AGORA });
    const filtros = chamadas.filter((c) => c.tabela === "students" && c.metodo === "eq").map((c) => c.args);
    expect(filtros).toContainEqual(["user_id", "u-logado"]);
  });
});

describe("pagamentosFeitosDoUsuario", () => {
  const pago = (id: string, paid_at: string, extra: Record<string, unknown> = {}) => ({
    id,
    student_id: "a1",
    amount: 150,
    paid_amount: null,
    paid_at,
    due_date: "2026-12-10",
    description: "Mensalidade",
    payment_method: "pix",
    invoice_url: null,
    status: "pago",
    students: { full_name: "Ana Souza" },
    ...extra,
  });

  it("sem aluno vinculado, lista vazia e nenhuma consulta de cobranças (admin que não é aluno não vê a academia)", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: [] }, guardians: { data: [] } });
    await expect(pagamentosFeitosDoUsuario({ supabase: cliente, userId: "adm" })).resolves.toEqual([]);
    expect(chamadas.some((c) => c.tabela === "charges")).toBe(false);
  });

  it("consulta só os alunos do usuário, só pagas, e devolve da mais recente para a mais antiga", async () => {
    const { cliente, chamadas } = fakeSupabase({
      students: { data: [aluno] },
      guardians: { data: [] },
      charges: { data: [pago("velha", "2026-10-05T12:00:00Z"), pago("nova", "2026-12-04T12:00:00Z"), pago("estornada", "2026-12-05T12:00:00Z", { status: "estornado" })] },
    });
    const r = await pagamentosFeitosDoUsuario({ supabase: cliente, userId: "u1" });
    expect(r.map((x) => x.id)).toEqual(["nova", "velha"]);
    const c = chamadas.filter((x) => x.tabela === "charges");
    expect(c.find((x) => x.metodo === "in")?.args).toEqual(["student_id", ["a1"]]);
    expect(c.find((x) => x.metodo === "eq")?.args).toEqual(["status", "pago"]);
  });

  it("erro do banco sobe (a tela mostra a mensagem de erro, nunca uma lista errada)", async () => {
    const { cliente } = fakeSupabase({ students: { data: [aluno] }, guardians: { data: [] }, charges: { error: new Error("falhou") } });
    await expect(pagamentosFeitosDoUsuario({ supabase: cliente, userId: "u1" })).rejects.toThrow("falhou");
  });
});

describe("atualizarMeuTelefone", () => {
  it("telefone inválido é recusado sem tocar no banco", async () => {
    const { cliente, chamadas } = fakeSupabase({});
    await expect(atualizarMeuTelefone({ supabase: cliente, userId: "u1", telefone: "123" })).rejects.toThrow(/inv[aá]lido/i);
    expect(chamadas).toEqual([]);
  });

  it("grava formatado, só nas linhas do próprio login (aluno e responsável)", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: [{ id: "a1" }] }, guardians: { data: [] } });
    const r = await atualizarMeuTelefone({ supabase: cliente, userId: "u-logado", telefone: "11 91234-5678" });
    expect(r.telefone).toBe("(11) 91234-5678");
    const upd = chamadas.filter((c) => c.metodo === "update");
    expect(upd.map((c) => c.tabela).sort()).toEqual(["guardians", "profiles", "students"]);
    expect(upd[0]?.args).toEqual([{ phone: "(11) 91234-5678" }]);
    const filtros = chamadas.filter((c) => c.metodo === "eq").map((c) => c.args);
    expect(filtros).toEqual([["user_id", "u-logado"], ["user_id", "u-logado"], ["id", "u-logado"]]);
    // O perfil só é tocado se já tinha número (neq "" exclui nulo e vazio).
    expect(chamadas.find((c) => c.tabela === "profiles" && c.metodo === "neq")?.args).toEqual(["phone", ""]);
  });

  it("login sem cadastro de aluno nem de responsável: erro claro", async () => {
    const { cliente } = fakeSupabase({ students: { data: [] }, guardians: { data: [] } });
    await expect(atualizarMeuTelefone({ supabase: cliente, userId: "adm", telefone: "11912345678" })).rejects.toThrow(/cadastro/i);
  });

  it("erro do banco sobe", async () => {
    const { cliente } = fakeSupabase({ students: { error: new Error("falhou") }, guardians: { data: [] } });
    await expect(atualizarMeuTelefone({ supabase: cliente, userId: "u1", telefone: "11912345678" })).rejects.toThrow("falhou");
  });
});

describe("meusAvisos", () => {
  const aviso = (id: string, canal: string, criado: string, extra: Record<string, unknown> = {}) => ({
    id,
    tipo: "atraso",
    texto: `texto ${id}`,
    chave: `atraso:c1:a1:${canal}`,
    canal,
    status: "enviada",
    created_at: criado,
    enviado_em: criado,
    ...extra,
  });

  it("sem cadastro de aluno nem de responsável, nada é consultado em notificacoes", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: [] }, guardians: { data: [] } });
    await expect(meusAvisos({ supabase: cliente, userId: "adm", agora: AGORA })).resolves.toEqual([]);
    expect(chamadas.some((c) => c.tabela === "notificacoes")).toBe(false);
  });

  it("escopo: só o que foi endereçado ao próprio cadastro, só enviados, só WhatsApp/e-mail", async () => {
    const { cliente, chamadas } = fakeSupabase({
      students: { data: [{ id: "a1" }] },
      guardians: { data: [] },
      notificacoes: { data: [] },
    });
    await meusAvisos({ supabase: cliente, userId: "u-logado", agora: AGORA });
    const n = chamadas.filter((c) => c.tabela === "notificacoes");
    expect(n.find((c) => c.metodo === "eq")?.args).toEqual(["destinatario_tipo", "aluno"]);
    expect(n.find((c) => c.metodo === "in" && c.args[0] === "student_id")?.args).toEqual(["student_id", ["a1"]]);
    expect(n.find((c) => c.metodo === "in" && c.args[0] === "canal")?.args).toEqual(["canal", ["whatsapp", "email"]]);
    expect(n.find((c) => c.metodo === "in" && c.args[0] === "status")?.args).toEqual(["status", ["enviada", "lida"]]);
    // Sem responsável vinculado, não há segunda consulta.
    expect(n.some((c) => c.metodo === "in" && c.args[0] === "guardian_id")).toBe(false);
  });

  it("a mesma mensagem por WhatsApp e e-mail aparece uma vez; mais recente primeiro", async () => {
    const { cliente } = fakeSupabase({
      students: { data: [{ id: "a1" }] },
      guardians: { data: [] },
      notificacoes: {
        data: [
          aviso("velho", "whatsapp", "2026-12-01T12:00:00Z", { chave: "lembrete_vespera:c0:a1:whatsapp" }),
          aviso("zap", "whatsapp", "2026-12-09T12:00:00Z"),
          aviso("mail", "email", "2026-12-09T12:00:01Z"),
        ],
      },
    });
    const r = await meusAvisos({ supabase: cliente, userId: "u1", agora: AGORA });
    expect(r.map((a) => a.id)).toEqual(["mail", "velho"]);
  });

  it("erro do banco sobe", async () => {
    const { cliente } = fakeSupabase({ students: { data: [{ id: "a1" }] }, guardians: { data: [] }, notificacoes: { error: new Error("falhou") } });
    await expect(meusAvisos({ supabase: cliente, userId: "u1", agora: AGORA })).rejects.toThrow("falhou");
  });
});