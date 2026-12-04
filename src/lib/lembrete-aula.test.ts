import { describe, expect, it } from "vitest";
import { endpointDePushValido, minutosDoHorario, textoDoLembrete, turmasParaLembrar } from "./lembrete-aula";

const t = (id: string, start_time: string, weekdays = [1, 3, 5]) => ({ id, name: id, weekdays, start_time });

describe("minutosDoHorario", () => {
  it("lê HH:MM e HH:MM:SS; recusa lixo", () => {
    expect(minutosDoHorario("20:00:00")).toBe(1200);
    expect(minutosDoHorario("06:30")).toBe(390);
    expect(minutosDoHorario("25:00")).toBeNull();
    expect(minutosDoHorario("")).toBeNull();
    expect(minutosDoHorario(null)).toBeNull();
  });
});

describe("turmasParaLembrar", () => {
  const seg = 1;
  it("aula das 20h: lembra a partir das 19h e até antes de começar", () => {
    const turmas = [t("adultos", "20:00:00")];
    expect(turmasParaLembrar(turmas, seg, 18 * 60 + 59)).toEqual([]); // 61 min antes: ainda não
    expect(turmasParaLembrar(turmas, seg, 19 * 60).map((x) => x.id)).toEqual(["adultos"]); // 60 min antes
    expect(turmasParaLembrar(turmas, seg, 19 * 60 + 45).map((x) => x.id)).toEqual(["adultos"]); // ciclo seguinte também
    expect(turmasParaLembrar(turmas, seg, 20 * 60)).toEqual([]); // começou: não lembra mais
  });
  it("só turmas do dia da semana", () => {
    expect(turmasParaLembrar([t("adultos", "20:00", [2, 4])], seg, 19 * 60)).toEqual([]);
  });
  it("horário inválido ou dias faltando não quebram", () => {
    expect(turmasParaLembrar([t("x", "lixo"), { id: "y", name: "y", weekdays: null as never, start_time: "20:00" }], seg, 19 * 60)).toEqual([]);
  });
  it("aula logo depois da meia-noite não é confundida com a de ontem", () => {
    expect(turmasParaLembrar([t("cedo", "00:30")], seg, 23 * 60 + 50)).toEqual([]);
  });
});

describe("textoDoLembrete", () => {
  it("para o próprio aluno", () => {
    expect(textoDoLembrete({ turma: "Adultos", inicio: "20:00:00", proprio: true, dependentes: [] })).toEqual({
      titulo: "Aula às 20:00 🥋",
      corpo: "Hoje tem Adultos às 20:00. Te esperamos no tatame!",
    });
  });
  it("para o responsável, com o primeiro nome dos filhos", () => {
    expect(textoDoLembrete({ turma: "Kids", inicio: "18:00", proprio: false, dependentes: ["Pedro Souza", "Ana Souza"] }).corpo).toBe(
      "Hoje tem Kids às 18:00 para Pedro e Ana. Até já!",
    );
  });
  it("aluno que também leva o filho na mesma turma", () => {
    expect(textoDoLembrete({ turma: "Família", inicio: "10:00", proprio: true, dependentes: ["Pedro"] }).corpo).toContain("para você e Pedro");
  });
  it("nunca fala de pagamento", () => {
    const { corpo, titulo } = textoDoLembrete({ turma: "Adultos", inicio: "20:00", proprio: true, dependentes: [] });
    expect(`${titulo} ${corpo}`).not.toMatch(/pag|cobran|venc|R\$/i);
  });
});

describe("endpointDePushValido", () => {
  it("aceita os serviços de notificação dos navegadores", () => {
    expect(endpointDePushValido("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(endpointDePushValido("https://web.push.apple.com/QGx")).toBe(true);
    expect(endpointDePushValido("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
  });
  it("recusa qualquer outro endereço (o servidor nunca faz POST para onde o navegador mandar)", () => {
    expect(endpointDePushValido("http://fcm.googleapis.com/x")).toBe(false);
    expect(endpointDePushValido("https://evil.com/fcm.googleapis.com")).toBe(false);
    expect(endpointDePushValido("https://fcm.googleapis.com.evil.com/x")).toBe(false);
    expect(endpointDePushValido("https://127.0.0.1/x")).toBe(false);
    expect(endpointDePushValido("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(endpointDePushValido(42)).toBe(false);
  });
});
