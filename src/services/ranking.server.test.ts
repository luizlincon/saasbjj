import { describe, expect, it } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { definirParticipacao, fotoDoRanking, rankingAdultos } from "./ranking.server";

const AGORA = new Date("2026-12-10T15:00:00Z");
const adulto = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({ id, full_name: nome, belt: "azul", birth_date: "1990-05-01", ...extra });
const presenca = (student_id: string, attended_on: string) => ({ student_id, attended_on });

describe("rankingAdultos", () => {
  it("só consulta quem autorizou e está ativo, e a presença só deles, a partir de 1º de janeiro", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: [] }, attendance: { data: [] } });
    await rankingAdultos({ supabase: cliente, userId: "u1", periodo: "mes", agora: AGORA });
    const eqs = chamadas.filter((c) => c.tabela === "students" && c.metodo === "eq").map((c) => c.args);
    expect(eqs).toContainEqual(["ranking_visivel", true]);
    expect(eqs).toContainEqual(["status", "ativo"]);
    // Sem participantes, nem consulta presença.
    expect(chamadas.some((c) => c.tabela === "attendance")).toBe(false);
  });

  it("criança (15 anos) autorizada não entra; adulto entra, com nome abreviado", async () => {
    const { cliente } = fakeSupabase({
      students: { data: [adulto("a1", "Maria Souza Lima"), adulto("k1", "Pedrinho Kid", { birth_date: "2011-06-01" })] },
      attendance: { data: [presenca("a1", "2026-12-08"), presenca("k1", "2026-12-08")] },
    });
    const r = await rankingAdultos({ supabase: cliente, userId: "u1", periodo: "mes", agora: AGORA });
    expect(r.itens.map((i) => i.nome)).toEqual(["Maria L."]);
    expect(r.totalDeParticipantes).toBe(1);
  });

  it("pontos do mês: presença fora do mês conta só no ano", async () => {
    const dados = {
      students: { data: [adulto("a1", "Ana Paula")] },
      attendance: { data: [presenca("a1", "2026-11-20"), presenca("a1", "2026-12-08")] },
    };
    const mes = await rankingAdultos({ supabase: fakeSupabase(dados).cliente, userId: "u1", periodo: "mes", agora: AGORA });
    const ano = await rankingAdultos({ supabase: fakeSupabase(dados).cliente, userId: "u1", periodo: "ano", agora: AGORA });
    expect(mes.itens[0]).toMatchObject({ pontos: 10, aulas: 1 });
    expect(ano.itens[0]).toMatchObject({ pontos: 20, aulas: 2 });
  });

  it("ordena por pontos e marca quem está olhando; calcula quanto falta para o de cima", async () => {
    const { cliente } = fakeSupabase({
      students: (m) =>
        m.includes("maybeSingle")
          ? { data: { id: "b", birth_date: "1990-05-01", ranking_visivel: true } }
          : { data: [adulto("a", "Ana Lima"), adulto("b", "Bia Lima")] },
      attendance: { data: [presenca("a", "2026-12-01"), presenca("a", "2026-12-02"), presenca("b", "2026-12-02")] },
    });
    const r = await rankingAdultos({ supabase: cliente, userId: "u-b", periodo: "mes", agora: AGORA });
    expect(r.itens.map((i) => [i.id, i.posicao, i.eu])).toEqual([["a", 1, false], ["b", 2, true]]);
    expect(r.eu).toMatchObject({ elegivel: true, participa: true, posicao: 2, pontos: 10, faltam: 10 });
  });

  it("aluno que não autorizou: não aparece, e recebe o convite (elegível, não participa)", async () => {
    const { cliente } = fakeSupabase({
      students: (m) =>
        m.includes("maybeSingle")
          ? { data: { id: "z", birth_date: "1990-05-01", ranking_visivel: false } }
          : { data: [adulto("a", "Ana Lima")] },
      attendance: { data: [presenca("a", "2026-12-02")] },
    });
    const r = await rankingAdultos({ supabase: cliente, userId: "u-z", periodo: "mes", agora: AGORA });
    expect(r.itens.some((i) => i.id === "z")).toBe(false);
    expect(r.eu).toMatchObject({ elegivel: true, participa: false, posicao: null, faltam: null });
  });

  it("primeiro lugar não tem 'faltam'", async () => {
    const { cliente } = fakeSupabase({
      students: (m) => (m.includes("maybeSingle") ? { data: { id: "a", birth_date: "1990-05-01", ranking_visivel: true } } : { data: [adulto("a", "Ana Lima")] }),
      attendance: { data: [presenca("a", "2026-12-02")] },
    });
    const r = await rankingAdultos({ supabase: cliente, userId: "u-a", periodo: "mes", agora: AGORA });
    expect(r.eu?.faltam).toBeNull();
  });

  it("erro do banco sobe (nunca um ranking errado)", async () => {
    const { cliente } = fakeSupabase({ students: { error: new Error("falhou") } });
    await expect(rankingAdultos({ supabase: cliente, userId: "u1", periodo: "mes", agora: AGORA })).rejects.toThrow("falhou");
  });
});

describe("definirParticipacao", () => {
  const aluno = (extra: Record<string, unknown> = {}) => ({ id: "a1", birth_date: "1990-05-01", status: "ativo", ...extra });

  it("adulto ativo liga a própria participação (alvo pelo login)", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: aluno() } });
    await expect(definirParticipacao({ supabase: cliente, userId: "u-logado", visivel: true, agora: AGORA })).resolves.toEqual({ visivel: true });
    expect(chamadas.find((c) => c.metodo === "eq" && c.args[0] === "user_id")?.args).toEqual(["user_id", "u-logado"]);
    expect(chamadas.find((c) => c.metodo === "update")?.args).toEqual([{ ranking_visivel: true }]);
  });

  it("menor de 16 anos é recusado e nada é gravado", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: aluno({ birth_date: "2012-01-01" }) } });
    await expect(definirParticipacao({ supabase: cliente, userId: "u1", visivel: true, agora: AGORA })).rejects.toThrow(/16 anos/);
    expect(chamadas.some((c) => c.metodo === "update")).toBe(false);
  });

  it("sem cadastro de aluno: erro claro", async () => {
    const { cliente } = fakeSupabase({ students: { data: null } });
    await expect(definirParticipacao({ supabase: cliente, userId: "adm", visivel: true, agora: AGORA })).rejects.toThrow(/cadastro/);
  });

  it("matrícula inativa não entra, mas pode sair", async () => {
    const dados = { students: { data: aluno({ status: "inativo" }) } };
    await expect(definirParticipacao({ supabase: fakeSupabase(dados).cliente, userId: "u1", visivel: true, agora: AGORA })).rejects.toThrow(/ativa/);
    await expect(definirParticipacao({ supabase: fakeSupabase(dados).cliente, userId: "u1", visivel: false, agora: AGORA })).resolves.toEqual({ visivel: false });
  });
});

describe("fotoDoRanking", () => {
  const FOTO = "data:image/jpeg;base64,/9j/4AAQ";
  const linha = (extra: Record<string, unknown> = {}) => ({ photo_url: FOTO, birth_date: "1990-05-01", status: "ativo", ranking_visivel: true, ...extra });

  it("devolve a foto de adulto ativo que autorizou", async () => {
    const { cliente } = fakeSupabase({ students: { data: linha() } });
    const f = await fotoDoRanking(cliente, "a1", AGORA);
    expect(f?.tipo).toBe("image/jpeg");
    expect(f?.bytes.length).toBeGreaterThan(0);
  });

  it.each([
    ["não autorizou", { ranking_visivel: false }],
    ["criança", { birth_date: "2014-01-01" }],
    ["inativo", { status: "inativo" }],
    ["sem foto", { photo_url: null }],
    ["foto que não é JPEG", { photo_url: "data:text/html;base64,PGI+" }],
  ])("nega: %s", async (_nome, extra) => {
    const { cliente } = fakeSupabase({ students: { data: linha(extra) } });
    expect(await fotoDoRanking(cliente, "a1", AGORA)).toBeNull();
  });

  it("aluno inexistente ou erro: nega", async () => {
    expect(await fotoDoRanking(fakeSupabase({ students: { data: null } }).cliente, "x", AGORA)).toBeNull();
    expect(await fotoDoRanking(fakeSupabase({ students: { error: new Error("x") } }).cliente, "x", AGORA)).toBeNull();
  });
});

describe("rankingAdultos: virada de ano e matrícula pausada", () => {
  it("busca presença desde a segunda-feira da semana de 1º de janeiro (semana que cruza o ano fecha o bônus)", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: [adulto("a1", "Ana Lima")] }, attendance: { data: [] } });
    await rankingAdultos({ supabase: cliente, userId: "u1", periodo: "ano", agora: AGORA });
    // 1º/01/2026 é quinta: a semana começa em 29/12/2025.
    expect(chamadas.find((c) => c.tabela === "attendance" && c.metodo === "gte")?.args).toEqual(["attended_on", "2025-12-29"]);
  });

  it("aula de dezembro não entra nos pontos do ano novo, mas completa a semana", async () => {
    const agora = new Date("2026-01-04T15:00:00Z"); // domingo
    const { cliente } = fakeSupabase({
      students: { data: [adulto("a1", "Ana Lima")] },
      attendance: { data: [presenca("a1", "2025-12-29"), presenca("a1", "2025-12-31"), presenca("a1", "2026-01-02")] },
    });
    const r = await rankingAdultos({ supabase: cliente, userId: "u1", periodo: "ano", agora });
    // 2026: a aula de 02/01 (10) + o bônus da semana, conquistado na 3ª aula (02/01): +10.
    expect(r.itens[0]).toMatchObject({ aulas: 1, pontos: 20 });
  });

  it("autorizou mas a matrícula não está ativa: aparece como pausado, não como convite", async () => {
    const { cliente } = fakeSupabase({
      students: (m) =>
        m.includes("maybeSingle")
          ? { data: { id: "z", birth_date: "1990-05-01", ranking_visivel: true, status: "inadimplente" } }
          : { data: [] },
      attendance: { data: [] },
    });
    const r = await rankingAdultos({ supabase: cliente, userId: "u-z", periodo: "mes", agora: AGORA });
    expect(r.eu).toMatchObject({ elegivel: true, participa: false, pausado: true });
  });
});