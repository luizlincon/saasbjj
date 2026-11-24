import { describe, expect, it } from "vitest";
import {
  etapasConcluidas,
  intervaloDoMes,
  linkWhatsApp,
  origemDaMatricula,
  proximaAcao,
  resumoDaJornada,
  situacaoBoasVindas,
  somarMes,
  type Jornada,
} from "./matriculas-do-mes";

const completa: Jornada = { pago: true, boasVindas: "enviada", acessoCriado: true, rostoCadastrado: true, primeiroTreino: "2026-11-20" };

describe("origemDaMatricula", () => {
  it("cadastro em massa, recepção e site", () => {
    expect(origemDaMatricula([{ origin: "admin", notes: "Cadastro em massa (sem taxa de matrícula)" }])).toBe("massa");
    expect(origemDaMatricula([{ origin: "admin", notes: null }])).toBe("recepcao");
    expect(origemDaMatricula([{ origin: null, notes: null }])).toBe("site");
    expect(origemDaMatricula([])).toBe("site");
  });
});

describe("intervaloDoMes e somarMes", () => {
  it("usa o fuso de Brasília e vira o ano", () => {
    expect(intervaloDoMes("2026-11")).toEqual({ inicio: "2026-11-01T00:00:00-03:00", fim: "2026-12-01T00:00:00-03:00" });
    expect(intervaloDoMes("2026-12").fim).toBe("2027-01-01T00:00:00-03:00");
    expect(somarMes("2026-12", 1)).toBe("2027-01");
    expect(somarMes("2027-01", -1)).toBe("2026-12");
    expect(() => intervaloDoMes("2026-13")).toThrow();
  });
});

describe("situacaoBoasVindas", () => {
  it("um canal entregue basta; falha só quando nenhum chegou nem está na fila", () => {
    expect(situacaoBoasVindas([{ canal: "whatsapp", status: "enviada" }, { canal: "email", status: "expirada" }])).toBe("enviada");
    expect(situacaoBoasVindas([{ canal: "whatsapp", status: "falhou" }, { canal: "email", status: "pendente" }])).toBe("aguardando");
    expect(situacaoBoasVindas([{ canal: "whatsapp", status: "falhou" }, { canal: "email", status: "expirada" }])).toBe("falhou");
    expect(situacaoBoasVindas([])).toBe("nao_enviada");
  });
});

describe("jornada", () => {
  it("conta etapas e aponta a primeira pendente", () => {
    expect(etapasConcluidas(completa)).toBe(5);
    expect(proximaAcao(completa)).toBeNull();
    expect(proximaAcao({ ...completa, boasVindas: "falhou" })).toMatch(/boas-vindas/);
    expect(proximaAcao({ ...completa, rostoCadastrado: false, primeiroTreino: null })).toMatch(/rosto/);
    expect(proximaAcao({ ...completa, pago: false })).toMatch(/sem pagamento/);
  });
  it("resume quantos chegaram em cada etapa", () => {
    const r = resumoDaJornada([completa, { ...completa, rostoCadastrado: false, primeiroTreino: null }]);
    expect(r.map((x) => x.feitos)).toEqual([2, 2, 2, 1, 1]);
    expect(r[0]!.total).toBe(2);
  });
});

describe("linkWhatsApp", () => {
  it("monta o link com DDI e mensagem; sem telefone válido, nada", () => {
    expect(linkWhatsApp("(61) 99999-8888", "Oi")).toBe("https://wa.me/5561999998888?text=Oi");
    expect(linkWhatsApp("5561999998888", "a b")).toBe("https://wa.me/5561999998888?text=a%20b");
    expect(linkWhatsApp("123", "x")).toBeNull();
    expect(linkWhatsApp(null, "x")).toBeNull();
  });
});
