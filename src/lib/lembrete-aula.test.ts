import { describe, expect, it } from "vitest";
import {
  endpointDePushValido,
  minutosDoHorario,
  modalidadeAdultosDoDia,
  textoDoLembrete,
  textoDoPushDosAdultos,
  turmaDoPushDosAdultos,
  turmasParaLembrar,
} from "./lembrete-aula";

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

describe("push oficial dos adultos (19h)", () => {
  const noite = { id: "n", name: "Jiu-Jitsu Adulto", weekdays: [1, 3, 5], start_time: "20:00:00", age_group: "adult" };
  const semKimono = { id: "g", name: "Grappling", weekdays: [2, 4], start_time: "20:00:00", age_group: "adult" };
  const manha = { id: "m", name: "Manhã", weekdays: [1, 3, 5], start_time: "08:00:00", age_group: "adult" };
  const kids = { id: "k", name: "Kids", weekdays: [1, 3, 5], start_time: "19:00:00", age_group: "kids" };

  it("grade: seg/qua/sex com kimono, ter/qui sem kimono, fim de semana nada", () => {
    expect([1, 3, 5].map(modalidadeAdultosDoDia)).toEqual(Array(3).fill("Jiu-Jitsu com kimono"));
    expect([2, 4].map(modalidadeAdultosDoDia)).toEqual(Array(2).fill("Jiu-Jitsu sem kimono"));
    expect(modalidadeAdultosDoDia(0)).toBeNull();
    expect(modalidadeAdultosDoDia(6)).toBeNull();
  });

  it("só entre 19:00 e 19:44 e só em dia de aula", () => {
    const t = [noite, semKimono];
    expect(turmaDoPushDosAdultos(t, 1, 18 * 60 + 59)).toBeNull();
    expect(turmaDoPushDosAdultos(t, 1, 19 * 60)?.id).toBe("n");
    expect(turmaDoPushDosAdultos(t, 1, 19 * 60 + 44)?.id).toBe("n");
    expect(turmaDoPushDosAdultos(t, 1, 19 * 60 + 45)).toBeNull();
    expect(turmaDoPushDosAdultos(t, 2, 19 * 60)?.id).toBe("g");
    expect(turmaDoPushDosAdultos(t, 6, 19 * 60)).toBeNull();
  });

  it("ignora turma Kids, de manhã, desativada de hoje e que já começou", () => {
    expect(turmaDoPushDosAdultos([kids, manha], 1, 19 * 60)).toBeNull();
    expect(turmaDoPushDosAdultos([{ ...noite, start_time: "19:10:00" }], 1, 19 * 60 + 20)).toBeNull();
    expect(turmaDoPushDosAdultos([semKimono], 1, 19 * 60)).toBeNull();
  });

  it("a turma adulta da noite sai do lembrete de 1 h antes; a da manhã e a Kids continuam", () => {
    expect(turmasParaLembrar([noite], 1, 19 * 60)).toEqual([]);
    expect(turmasParaLembrar([manha], 1, 7 * 60 + 10).map((x) => x.id)).toEqual(["m"]);
    expect(turmasParaLembrar([kids], 1, 18 * 60 + 10).map((x) => x.id)).toEqual(["k"]);
  });

  it("texto oficial, sem falar de pagamento", () => {
    const x = textoDoPushDosAdultos({ modalidade: "Jiu-Jitsu com kimono", inicio: "20:00:00" });
    expect(x).toEqual({ titulo: "Treino hoje às 20:00 🥋", corpo: "Hoje tem Jiu-Jitsu com kimono às 20:00. Te esperamos no tatame!" });
    expect(JSON.stringify(x)).not.toMatch(/R\$|pag|mensalidade/i);
  });
});
