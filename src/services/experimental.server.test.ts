import { afterEach, describe, expect, it, vi } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import { agendarAula, atualizarStatusExperimental, carregarGrade, ExperimentalError, marcarMatriculouPorTelefones, type DadosAgendamento } from "./experimental.server";

afterEach(() => vi.restoreAllMocks());
const mem = (bd: Tabelas, o?: Parameters<typeof memSupabase>[1]) => memSupabase(bd, o).cliente;

// Segunda-feira 2026-11-09, 10:00 em Brasília
const AGORA = new Date("2026-11-09T13:00:00Z");

const MODELOS = [
  ["experimental_agendada", "Olá, {{nome}}! Aula de {{aluno}}: {{turma}}, {{data}} às {{hora}}. Local: {{endereco}}. Kimono ou roupa de academia/futebol."],
  ["experimental_professor", "Experimental: {{aluno}} ({{tipo}}) na turma {{turma}}, {{data}} às {{hora}}. Contato: {{contato}} ({{telefone}})."],
  ["experimental_lembrete", "{{nome}}, a aula de {{aluno}} começa em 1 hora ({{hora}})."],
  ["experimental_lembrete_professor", "Daqui a 1h: {{aluno}} ({{tipo}}) às {{hora}}."],
  ["experimental_pos", "{{nome}}, como foi a aula de {{aluno}}? Matricule-se: {{link_matricula}}"],
].map(([key, body]) => ({ key, body, active: true }));

function banco(extra: Partial<Tabelas> = {}): Tabelas {
  return {
    classes: [
      { id: "adulto-noite", name: "Jiu-Jitsu Adulto — Kimono", weekdays: [1, 3, 5], start_time: "20:00:00", end_time: "21:30:00", age_group: "adult", active: true, teacher_id: null },
      { id: "kids-tarde", name: "Kids", weekdays: [2, 4], start_time: "18:00:00", end_time: "19:00:00", age_group: "kids", active: true, teacher_id: "prof1", teachers: { id: "prof1", phone: "(61) 98888-0001", user_id: "u-prof" } },
    ],
    aulas_experimentais: [],
    leads: [],
    notificacoes: [],
    whatsapp_templates: MODELOS.map((m) => ({ ...m })),
    academy_settings: [{ address: "Quadra 75, Planaltina", closed_days: [], holidays: [], whatsapp: null, phone: null }],
    teachers: [],
    ...extra,
  };
}

const ADULTO: DadosAgendamento = { classId: "adulto-noite", data: "2026-11-09", tipo: "adulto", alunoNome: "João da Silva", contatoNome: "João da Silva", telefone: "(61) 99999-1234" };
const KIDS: DadosAgendamento = { classId: "kids-tarde", data: "2026-11-10", tipo: "kids", alunoNome: "Pedro Souza", idade: 8, contatoNome: "Maria Souza", telefone: "61 98888-7777", email: "maria@x.com" };

const rodar = (bd: Tabelas, d: DadosAgendamento, agora = AGORA) =>
  agendarAula(mem(bd, { unico: { aulas_experimentais: [{ cols: ["class_id", "data", "telefone", "aluno_nome"], onde: (l) => (l["status"] ?? "agendada") === "agendada" }] }, aoInserir: (t, l) => { if (t === "aulas_experimentais") { l["status"] ??= "agendada"; l["id"] ??= `exp-${bd["aulas_experimentais"]!.length}`; } } }) as never, d, { agora, siteUrl: "https://www.progressivebjj.com.br" });

describe("grade", () => {
  it("mostra só as turmas do tipo, com vagas", async () => {
    const bd = banco();
    const g = await carregarGrade(mem(bd) as never, "adulto", AGORA);
    expect(g.slice(0, 2).map((a) => `${a.data} ${a.inicio} ${a.vagas}`)).toEqual(["2026-11-09 20:00 5", "2026-11-11 20:00 5"]);
    const k = await carregarGrade(mem(bd) as never, "kids", AGORA);
    expect(k.every((a) => a.turma === "Kids")).toBe(true);
  });

  it("aulas já marcadas reduzem as vagas; dia fechado some", async () => {
    const bd = banco({ aulas_experimentais: [{ class_id: "adulto-noite", data: "2026-11-09", status: "agendada" }, { class_id: "adulto-noite", data: "2026-11-09", status: "cancelada" }], academy_settings: [{ closed_days: ["2026-11-11"], holidays: [{ date: "2026-11-13" }] }] });
    const g = await carregarGrade(mem(bd) as never, "adulto", AGORA);
    expect(g[0]).toMatchObject({ data: "2026-11-09", vagas: 4 }); // a cancelada não ocupa vaga
    expect(g.some((a) => a.data === "2026-11-11" || a.data === "2026-11-13")).toBe(false);
  });
});

describe("agendar: fluxo completo", () => {
  it("adulto: grava a aula, cria o lead e enfileira confirmação, lembrete 1h antes, 'como foi?' e avisos ao professor", async () => {
    const bd = banco();
    const r = await rodar(bd, ADULTO);
    expect(r).toMatchObject({ turma: "Jiu-Jitsu Adulto — Kimono", quando: "segunda-feira, 09/11", hora: "20:00", avisos: true });
    expect(bd["aulas_experimentais"]![0]).toMatchObject({ telefone: "5561999991234", para_kids: false, status: "agendada" });
    expect(bd["leads"]![0]).toMatchObject({ origem: "aula_experimental", nome: "João da Silva", telefone: "5561999991234" });

    const por = (tipo: string) => bd["notificacoes"]!.filter((n) => n["tipo"] === tipo);
    const conf = por("experimental_agendada")[0]!;
    expect(conf).toMatchObject({ canal: "whatsapp", destinatario_tipo: "lead", destino: "5561999991234", status: "pendente" });
    expect(conf["texto"]).toContain("segunda-feira, 09/11 às 20:00");
    expect(conf["texto"]).toContain("Quadra 75, Planaltina");
    expect(conf["enviar_apos"]).toBe(AGORA.toISOString()); // sai já, sem esperar a janela
    // lembrete: 19h de Brasília = 22h UTC
    expect(por("experimental_lembrete")[0]).toMatchObject({ enviar_apos: "2026-11-09T22:00:00.000Z", expira_em: "2026-11-09T23:00:00.000Z" });
    // 'como foi?' no dia seguinte, 10h de Brasília
    const pos = por("experimental_pos")[0]!;
    expect(pos["enviar_apos"]).toBe("2026-11-10T13:00:00.000Z");
    expect(pos["texto"]).toContain("https://www.progressivebjj.com.br/matricula");
    // professor: sem professor na turma nem telefone cadastrado, fica o cartão do painel para a administração
    expect(por("experimental_professor").map((n) => [n["canal"], n["destinatario_tipo"]])).toEqual([["painel", "admin"]]);
    expect(por("experimental_lembrete_professor")).toHaveLength(0);
  });

  it("kids: aviso vai ao responsável e o professor da turma recebe no WhatsApp (agendamento e lembrete)", async () => {
    const bd = banco();
    await rodar(bd, KIDS);
    expect(bd["aulas_experimentais"]![0]).toMatchObject({ para_kids: true, idade: 8, aluno_nome: "Pedro Souza", contato_nome: "Maria Souza" });
    const conf = bd["notificacoes"]!.find((n) => n["tipo"] === "experimental_agendada")!;
    expect(conf["texto"]).toContain("Maria"); // fala com o responsável
    expect(conf["texto"]).toContain("Pedro Souza");
    const prof = bd["notificacoes"]!.filter((n) => n["destinatario_tipo"] === "professor");
    expect(prof.map((n) => [n["tipo"], n["canal"], n["destino"]])).toEqual(
      expect.arrayContaining([
        ["experimental_professor", "whatsapp", "5561988880001"],
        ["experimental_lembrete_professor", "whatsapp", "5561988880001"],
        ["experimental_professor", "painel", null],
      ]),
    );
    expect(prof.find((n) => n["tipo"] === "experimental_professor" && n["canal"] === "whatsapp")!["texto"]).toMatch(/Pedro Souza \(Kids\).*Maria Souza \(5561988887777\)/);
  });

  it("sem professor na turma: avisa os professores ativos com telefone; sem eles, o WhatsApp da academia", async () => {
    const a = banco({ teachers: [{ id: "p9", phone: "61977770000", active: true }] });
    await rodar(a, ADULTO);
    expect(a["notificacoes"]!.some((n) => n["tipo"] === "experimental_professor" && n["destino"] === "5561977770000")).toBe(true);
    const b = banco({ academy_settings: [{ address: "", whatsapp: "(61) 96666-0000", closed_days: [], holidays: [] }] });
    await rodar(b, ADULTO);
    expect(b["notificacoes"]!.some((n) => n["tipo"] === "experimental_professor" && n["destino"] === "5561966660000")).toBe(true);
  });

  it("modelo ausente: o agendamento vale e só o aviso daquele tipo não é gerado", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bd = banco({ whatsapp_templates: MODELOS.filter((m) => m.key !== "experimental_pos").map((m) => ({ ...m })) });
    await rodar(bd, ADULTO);
    expect(bd["notificacoes"]!.some((n) => n["tipo"] === "experimental_pos")).toBe(false);
    expect(bd["notificacoes"]!.some((n) => n["tipo"] === "experimental_agendada")).toBe(true);
  });
});

describe("agendar: recusas", () => {
  const msg = async (bd: Tabelas, d: Partial<DadosAgendamento>) => (await rodar(bd, { ...ADULTO, ...d }).catch((e) => e)) as Error;

  it("dados inválidos", async () => {
    expect((await msg(banco(), { telefone: "123" })).message).toMatch(/WhatsApp válido/);
    expect((await msg(banco(), { alunoNome: "Jo" })).message).toMatch(/nome completo/);
    expect((await msg(banco(), { email: "nao-e-email" })).message).toMatch(/e-mail/);
    expect((await msg(banco(), { ...KIDS, idade: 20 })).message).toMatch(/idade/);
    expect((await msg(banco(), { ...KIDS, idade: undefined })).message).toMatch(/idade/);
  });
  it("horário que não existe na grade (inventado, no passado ou de outro tipo)", async () => {
    expect(await msg(banco(), { classId: "nao-existe" })).toBeInstanceOf(ExperimentalError);
    expect((await msg(banco(), { data: "2026-11-10" })).message).toMatch(/não está mais disponível/); // terça: turma adulto só seg/qua/sex
    expect((await msg(banco(), { classId: "kids-tarde", data: "2026-11-10" })).message).toMatch(/não está mais disponível/); // kids não aparece em "adulto"
    expect((await msg(banco(), { data: "2020-01-06" })).message).toMatch(/não está mais disponível/);
  });
  it("lotada", async () => {
    const lotada = Array.from({ length: 5 }, () => ({ class_id: "adulto-noite", data: "2026-11-09", status: "agendada" }));
    expect((await msg(banco({ aulas_experimentais: lotada }), {})).message).toMatch(/lotado/);
  });
  it("mesmo WhatsApp não acumula aulas futuras sem limite", async () => {
    const futuras = [{ class_id: "x", data: "2026-11-11", telefone: "5561999991234", status: "agendada" }, { class_id: "y", data: "2026-11-13", telefone: "5561999991234", status: "agendada" }];
    expect((await msg(banco({ aulas_experimentais: futuras }), {})).message).toMatch(/já tem aulas experimentais marcadas/);
  });
  it("mesma aula marcada duas vezes", async () => {
    const bd = banco();
    await rodar(bd, ADULTO);
    expect((await msg(bd, {})).message).toMatch(/já marcou essa aula/);
  });
  it("nada é gravado quando recusa", async () => {
    const bd = banco();
    await msg(bd, { telefone: "1" });
    expect(bd["aulas_experimentais"]).toHaveLength(0);
    expect(bd["notificacoes"]).toHaveLength(0);
    expect(bd["leads"]).toHaveLength(0);
  });
});

describe("depois de marcada", () => {
  it("cancelar tira todos os avisos pendentes", async () => {
    const bd = banco();
    const r = await rodar(bd, ADULTO);
    await atualizarStatusExperimental(mem(bd) as never, r.id, "cancelada");
    expect(bd["aulas_experimentais"]![0]!["status"]).toBe("cancelada");
    expect(bd["notificacoes"]!.every((n) => n["status"] === "cancelada")).toBe(true);
  });
  it("faltou: lembrete e 'como foi?' saem da fila", async () => {
    const bd = banco();
    const r = await rodar(bd, ADULTO);
    await atualizarStatusExperimental(mem(bd) as never, r.id, "faltou");
    const ativos = bd["notificacoes"]!.filter((n) => n["status"] === "pendente").map((n) => n["tipo"]);
    expect(ativos).not.toContain("experimental_pos");
    expect(ativos).not.toContain("experimental_lembrete");
  });
  it("compareceu: o 'como foi?' continua e o lembrete (que já passou) sai", async () => {
    const bd = banco();
    const r = await rodar(bd, ADULTO);
    await atualizarStatusExperimental(mem(bd) as never, r.id, "compareceu");
    expect(bd["notificacoes"]!.find((n) => n["tipo"] === "experimental_pos")!["status"]).toBe("pendente");
  });
  it("matriculou (pagou a matrícula com o mesmo WhatsApp): o convite para se matricular não sai e o lead vira aluno", async () => {
    const bd = banco();
    await rodar(bd, ADULTO);
    const n = await marcarMatriculouPorTelefones(mem(bd) as never, ["(61) 99999-1234", null]);
    expect(n).toBe(1);
    expect(bd["aulas_experimentais"]![0]!["status"]).toBe("matriculou");
    expect(bd["leads"]![0]!["status"]).toBe("convertido");
    expect(bd["notificacoes"]!.find((x) => x["tipo"] === "experimental_pos")!["status"]).toBe("cancelada");
  });
  it("aula inexistente", async () => {
    await expect(atualizarStatusExperimental(mem(banco()) as never, "nada", "faltou")).rejects.toThrow(ExperimentalError);
  });
});
