import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { brtParts } from "@/lib/brt";
import { cancelarInscricao, enviarLembretesDeAula, enviarTeste, inscrever } from "./push.server";

// 19:00 em Brasília (22:00 UTC).
const AGORA = new Date("2026-12-07T22:00:00Z");
const DIA = brtParts(AGORA).weekday;

const turma = { id: "t-adultos", name: "Adultos", weekdays: [DIA], start_time: "20:00:00" };
const aparelho = (id: string, user_id: string) => ({ id, user_id, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, p256dh: "p", auth: "a", falhas: 0 });

function cenario(opts: { matriculas: unknown[]; inscricoes: unknown[]; reservaNova?: boolean; turmas?: unknown[]; presencas?: unknown[] }) {
  return fakeSupabase({
    classes: { data: opts.turmas ?? [turma] },
    class_enrollments: { data: opts.matriculas },
    students: { data: (opts.presencas ?? []).map((p) => (p as { students: unknown }).students) },
    push_inscricoes: (m) => (m.includes("in") && m.includes("select") ? { data: opts.inscricoes } : { data: null }),
    push_lembretes_aula: { data: opts.reservaNova === false ? [] : [{ user_id: "x" }] },
  });
}

const aluno = (o: Partial<{ id: string; full_name: string; status: string; is_minor: boolean; user_id: string | null; resp: string[] }>) => ({
  class_id: turma.id,
  students: {
    id: o.id ?? "s1",
    full_name: o.full_name ?? "Luiz Silva",
    status: o.status ?? "ativo",
    is_minor: o.is_minor ?? false,
    user_id: o.user_id === undefined ? "u-aluno" : o.user_id,
    guardian_students: (o.resp ?? []).map((uid) => ({ guardians: { user_id: uid } })),
  },
});

describe("enviarLembretesDeAula", () => {
  it("aula das 20h às 19h: avisa o aluno ativo com aparelho inscrito", async () => {
    const { cliente, chamadas } = cenario({ matriculas: [aluno({})], inscricoes: [aparelho("i1", "u-aluno")] });
    const enviar = vi.fn(async () => {});
    const r = await enviarLembretesDeAula({ supabase: cliente, enviar, agora: AGORA });
    expect(r).toMatchObject({ turmas: 1, pessoas: 1, enviadas: 1, falhas: 0 });
    expect(enviar).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: "https://fcm.googleapis.com/fcm/send/i1" }),
      expect.objectContaining({ titulo: "Aula às 20:00 🥋", corpo: "Hoje tem Adultos às 20:00. Te esperamos no tatame!" }),
    );
    // Reserva por pessoa/turma/dia ANTES do envio.
    const reserva = gravou(chamadas, "push_lembretes_aula", "upsert")[0]!;
    expect(reserva.args[0]).toEqual({ user_id: "u-aluno", class_id: turma.id, data: brtParts(AGORA).todayISO });
    expect(reserva.args[1]).toMatchObject({ ignoreDuplicates: true });
  });

  it("turma aberta Adulto: avisa os alunos ativos adultos (filtra por faixa) e nunca o responsável de um adulto", async () => {
    const { cliente, chamadas } = cenario({
      matriculas: [],
      turmas: [{ ...turma, age_group: "adult" }],
      presencas: [aluno({ id: "s1", resp: ["u-pai"] })],
      inscricoes: [aparelho("i1", "u-aluno")],
    });
    const enviar = vi.fn(async (_i: unknown, _m: unknown) => {});
    const r = await enviarLembretesDeAula({ supabase: cliente, enviar, agora: AGORA });
    expect(r).toMatchObject({ turmas: 1, pessoas: 1, enviadas: 1 });
    expect(chamadas.some((c) => c.tabela === "students" && c.metodo === "eq" && c.args[0] === "status" && c.args[1] === "ativo")).toBe(true);
    expect(chamadas.some((c) => c.tabela === "students" && c.metodo === "or" && String(c.args[0]).includes("is_minor"))).toBe(true);
    const busca = chamadas.find((c) => c.tabela === "push_inscricoes" && c.metodo === "in")!;
    expect(busca.args[1]).toEqual(["u-aluno"]);
  });

  it("turma aberta Kids: filtra menores e avisa o responsável", async () => {
    const { cliente, chamadas } = cenario({
      matriculas: [],
      turmas: [{ ...turma, age_group: "kids" }],
      presencas: [aluno({ id: "k1", full_name: "Pedro Souza", is_minor: true, user_id: null, resp: ["u-mae"] })],
      inscricoes: [aparelho("i9", "u-mae")],
    });
    const enviar = vi.fn(async (_i: unknown, _m: unknown) => {});
    await enviarLembretesDeAula({ supabase: cliente, enviar, agora: AGORA });
    expect(chamadas.some((c) => c.tabela === "students" && c.metodo === "eq" && c.args[0] === "is_minor" && c.args[1] === true)).toBe(true);
    expect(enviar.mock.calls[0]![1]).toMatchObject({ corpo: "Hoje tem Adultos às 20:00 para Pedro. Até já!" });
  });

  it("turma aberta sem faixa conhecida: não avisa ninguém", async () => {
    const { cliente, chamadas } = cenario({ matriculas: [], turmas: [{ ...turma, age_group: null }], presencas: [aluno({})], inscricoes: [aparelho("i1", "u-aluno")] });
    const enviar = vi.fn(async () => {});
    await enviarLembretesDeAula({ supabase: cliente, enviar, agora: AGORA });
    expect(enviar).not.toHaveBeenCalled();
    expect(chamadas.some((c) => c.tabela === "students")).toBe(false);
  });

  it("turma COM alunos vinculados: só eles, a faixa etária nem é consultada", async () => {
    const { cliente, chamadas } = cenario({ matriculas: [aluno({})], inscricoes: [aparelho("i1", "u-aluno")] });
    await enviarLembretesDeAula({ supabase: cliente, enviar: vi.fn(async () => {}), agora: AGORA });
    expect(chamadas.some((c) => c.tabela === "students")).toBe(false);
  });

  it("já lembrado hoje (reserva existente): não manda de novo", async () => {
    const { cliente } = cenario({ matriculas: [aluno({})], inscricoes: [aparelho("i1", "u-aluno")], reservaNova: false });
    const enviar = vi.fn(async () => {});
    const r = await enviarLembretesDeAula({ supabase: cliente, enviar, agora: AGORA });
    expect(enviar).not.toHaveBeenCalled();
    expect(r.pessoas).toBe(0);
  });

  it("fora da janela (ainda 2 h antes): nem consulta matrículas", async () => {
    const { cliente, chamadas } = cenario({ matriculas: [aluno({})], inscricoes: [], turmas: [{ ...turma, start_time: "21:30" }] });
    const r = await enviarLembretesDeAula({ supabase: cliente, enviar: vi.fn(), agora: AGORA });
    expect(r.turmas).toBe(0);
    expect(chamadas.some((c) => c.tabela === "class_enrollments")).toBe(false);
  });

  it("aluno inativo não recebe", async () => {
    const { cliente } = cenario({ matriculas: [aluno({ status: "inativo" })], inscricoes: [aparelho("i1", "u-aluno")] });
    const enviar = vi.fn(async () => {});
    await enviarLembretesDeAula({ supabase: cliente, enviar, agora: AGORA });
    expect(enviar).not.toHaveBeenCalled();
  });

  it("menor: avisa o responsável, uma vez só mesmo com dois filhos na turma", async () => {
    const { cliente } = cenario({
      matriculas: [
        aluno({ id: "k1", full_name: "Pedro Souza", is_minor: true, user_id: null, resp: ["u-mae"] }),
        aluno({ id: "k2", full_name: "Ana Souza", is_minor: true, user_id: null, resp: ["u-mae"] }),
      ],
      inscricoes: [aparelho("i9", "u-mae")],
    });
    const enviar = vi.fn(async (_i: unknown, _m: unknown) => {});
    await enviarLembretesDeAula({ supabase: cliente, enviar, agora: AGORA });
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar.mock.calls[0]![1]).toMatchObject({ corpo: "Hoje tem Adultos às 20:00 para Pedro e Ana. Até já!" });
  });

  it("adulto: o responsável cadastrado NÃO recebe (só o próprio aluno)", async () => {
    const { cliente, chamadas } = cenario({ matriculas: [aluno({ resp: ["u-pai"] })], inscricoes: [] });
    await enviarLembretesDeAula({ supabase: cliente, enviar: vi.fn(), agora: AGORA });
    const busca = chamadas.find((c) => c.tabela === "push_inscricoes" && c.metodo === "in")!;
    expect(busca.args[1]).toEqual(["u-aluno"]);
  });

  it("aparelho que não existe mais (410) é apagado; falha de um não para os outros", async () => {
    const { cliente, chamadas } = cenario({ matriculas: [aluno({})], inscricoes: [aparelho("velho", "u-aluno"), aparelho("novo", "u-aluno")] });
    const enviar = vi.fn(async (i: { endpoint: string }) => {
      if (i.endpoint.endsWith("velho")) throw Object.assign(new Error("gone"), { statusCode: 410 });
    });
    const r = await enviarLembretesDeAula({ supabase: cliente, enviar, agora: AGORA });
    expect(r).toMatchObject({ enviadas: 1, falhas: 1 });
    const apagou = chamadas.filter((c) => c.tabela === "push_inscricoes" && c.metodo === "delete");
    expect(apagou).toHaveLength(1);
  });
});

describe("inscrever / cancelar / testar", () => {
  it("recusa endpoint que não é de serviço de notificação (o servidor nunca faz POST para qualquer lugar)", async () => {
    const { cliente } = fakeSupabase({});
    await expect(
      inscrever({ supabase: cliente, userId: "u1", inscricao: { endpoint: "https://evil.com/x", keys: { p256dh: "p", auth: "a" } } }),
    ).rejects.toThrow(/compatível/);
  });

  it("grava com o dono vindo do login", async () => {
    const { cliente, chamadas } = fakeSupabase({ push_inscricoes: { data: [] } });
    await inscrever({ supabase: cliente, userId: "u1", inscricao: { endpoint: "https://web.push.apple.com/abc", keys: { p256dh: "p", auth: "a" } } });
    expect(gravou(chamadas, "push_inscricoes", "upsert")[0]!.args[0]).toMatchObject({ user_id: "u1", endpoint: "https://web.push.apple.com/abc" });
  });

  it("cancelar só apaga aparelho do próprio login", async () => {
    const { cliente, chamadas } = fakeSupabase({ push_inscricoes: { data: null } });
    await cancelarInscricao({ supabase: cliente, userId: "u1", endpoint: "https://web.push.apple.com/abc" });
    const filtros = chamadas.filter((c) => c.tabela === "push_inscricoes" && c.metodo === "eq").map((c) => c.args);
    expect(filtros).toContainEqual(["user_id", "u1"]);
  });

  it("teste sem aparelho inscrito avisa", async () => {
    const { cliente } = fakeSupabase({ push_inscricoes: { data: [] } });
    await expect(enviarTeste({ supabase: cliente, userId: "u1", enviar: vi.fn() })).rejects.toThrow(/Nenhum aparelho/);
  });
});

describe("push oficial dos adultos (19h)", () => {
  // Segunda 19:00 (com kimono) e terça 19:00 (sem kimono) em Brasília.
  const SEG = new Date("2026-12-07T22:00:00Z");
  const TER = new Date("2026-12-08T22:00:00Z");
  const noite = { id: "t-noite", name: "Jiu-Jitsu Adulto — Kimono", weekdays: [1, 2, 3, 4, 5], start_time: "20:00:00", age_group: "adult" };
  const adulto = (user_id: string | null) => ({ students: { id: `s-${user_id}`, full_name: "Fulano", status: "ativo", is_minor: false, user_id, guardian_students: [] } });

  function adultos(opts: { alunos: unknown[]; inscricoes: unknown[]; turmas?: unknown[]; reservaNova?: boolean }) {
    return fakeSupabase({
      classes: { data: opts.turmas ?? [noite] },
      // O vínculo existe (turma com poucos alunos vinculados), mas o push dos adultos NÃO depende dele.
      class_enrollments: { data: [aluno({ user_id: "u-vinculado" })] },
      students: { data: (opts.alunos as Array<{ students: unknown }>).map((a) => a.students) },
      push_inscricoes: (m) => (m.includes("in") && m.includes("select") ? { data: opts.inscricoes } : { data: null }),
      push_lembretes_aula: { data: opts.reservaNova === false ? [] : [{ user_id: "x" }] },
    });
  }

  it("segunda às 19h: avisa TODO adulto ativo com aparelho (mesmo sem vínculo com a turma), texto com kimono", async () => {
    const { cliente, chamadas } = adultos({ alunos: [adulto("u-a"), adulto("u-b")], inscricoes: [aparelho("i1", "u-a"), aparelho("i2", "u-b")] });
    const enviar = vi.fn(async (_i: unknown, _m: unknown) => {});
    const r = await enviarLembretesDeAula({ supabase: cliente, enviar, agora: SEG });
    expect(r).toMatchObject({ pessoas: 2, enviadas: 2, falhas: 0 });
    expect(enviar.mock.calls[0]![1]).toMatchObject({ titulo: "Treino hoje às 20:00 🥋", corpo: "Hoje tem Jiu-Jitsu com kimono às 20:00. Te esperamos no tatame!" });
    expect(chamadas.some((c) => c.tabela === "students" && c.metodo === "eq" && c.args[0] === "status" && c.args[1] === "ativo")).toBe(true);
    expect(chamadas.some((c) => c.tabela === "students" && c.metodo === "or" && String(c.args[0]).includes("is_minor"))).toBe(true);
    const reserva = gravou(chamadas, "push_lembretes_aula", "upsert")[0]!;
    expect(reserva.args[0]).toEqual({ user_id: "u-a", class_id: "t-noite", data: brtParts(SEG).todayISO });
  });

  it("terça às 19h: texto sem kimono", async () => {
    const { cliente } = adultos({ alunos: [adulto("u-a")], inscricoes: [aparelho("i1", "u-a")] });
    const enviar = vi.fn(async (_i: unknown, _m: unknown) => {});
    await enviarLembretesDeAula({ supabase: cliente, enviar, agora: TER });
    expect(enviar.mock.calls[0]![1]).toMatchObject({ corpo: "Hoje tem Jiu-Jitsu sem kimono às 20:00. Te esperamos no tatame!" });
  });

  it("não manda de novo no mesmo dia (reserva já existe) nem fora das 19h", async () => {
    const dup = adultos({ alunos: [adulto("u-a")], inscricoes: [aparelho("i1", "u-a")], reservaNova: false });
    const enviar = vi.fn(async () => {});
    await enviarLembretesDeAula({ supabase: dup.cliente, enviar, agora: SEG });
    const cedo = adultos({ alunos: [adulto("u-a")], inscricoes: [aparelho("i1", "u-a")] });
    await enviarLembretesDeAula({ supabase: cedo.cliente, enviar, agora: new Date("2026-12-07T21:30:00Z") });
    expect(enviar).not.toHaveBeenCalled();
    expect(cedo.chamadas.some((c) => c.tabela === "students")).toBe(false);
  });

  it("sem aula adulta à noite hoje: nada; aluno sem login nem é consultado", async () => {
    const sem = adultos({ alunos: [adulto("u-a")], inscricoes: [aparelho("i1", "u-a")], turmas: [{ ...noite, weekdays: [6] }] });
    const enviar = vi.fn(async () => {});
    await enviarLembretesDeAula({ supabase: sem.cliente, enviar, agora: SEG });
    expect(enviar).not.toHaveBeenCalled();
    const semLogin = adultos({ alunos: [adulto(null)], inscricoes: [] });
    await enviarLembretesDeAula({ supabase: semLogin.cliente, enviar, agora: SEG });
    expect(semLogin.chamadas.some((c) => c.tabela === "push_inscricoes" && c.metodo === "in")).toBe(false);
  });

  it("falha na consulta dos adultos não derruba o resto do ciclo", async () => {
    const { cliente } = fakeSupabase({
      classes: { data: [noite, { ...turma, id: "t-kids", age_group: "kids", start_time: "19:30:00" }] },
      class_enrollments: { data: [aluno({ id: "k1", full_name: "Pedro", is_minor: true, user_id: null, resp: ["u-mae"] })] },
      students: { data: null, error: { message: "boom" } },
      push_inscricoes: (m) => (m.includes("in") && m.includes("select") ? { data: [aparelho("i9", "u-mae")] } : { data: null }),
      push_lembretes_aula: { data: [{ user_id: "x" }] },
    });
    const enviar = vi.fn(async () => {});
    const r = await enviarLembretesDeAula({ supabase: cliente, enviar, agora: SEG });
    expect(r.enviadas).toBe(1);
  });
});
