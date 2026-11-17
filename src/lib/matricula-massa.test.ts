import { describe, expect, it } from "vitest";
import { cpfValido, lerLista, normalizarData, vencimentoDeDezembro } from "./matricula-massa";

const HOJE = "2026-11-17";

describe("vencimentoDeDezembro", () => {
  it("leva o dia escolhido para dezembro (20/11 → 20/12), seja qual for o dia", () => {
    expect(vencimentoDeDezembro(20, HOJE)).toBe("2026-12-20");
    expect(vencimentoDeDezembro(5, HOJE)).toBe("2026-12-05");
    expect(vencimentoDeDezembro(10, HOJE)).toBe("2026-12-10");
    expect(vencimentoDeDezembro(31, HOJE)).toBe("2026-12-31");
  });
  it("já em dezembro: dia que passou vai para janeiro; dia que vale fica", () => {
    expect(vencimentoDeDezembro(10, "2026-12-15")).toBe("2027-01-10");
    expect(vencimentoDeDezembro(20, "2026-12-15")).toBe("2026-12-20");
  });
  it("antes de novembro também cai em dezembro do mesmo ano", () => {
    expect(vencimentoDeDezembro(20, "2026-03-02")).toBe("2026-12-20");
  });
});

describe("cpfValido / normalizarData", () => {
  it("valida dígitos verificadores e rejeita repetidos", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cpfValido("529.982.247-24")).toBe(false);
  });
  it("aceita dd/mm/aaaa e aaaa-mm-dd e recusa data inexistente", () => {
    expect(normalizarData("14/03/1992")).toBe("1992-03-14");
    expect(normalizarData("1992-03-14")).toBe("1992-03-14");
    expect(normalizarData("31/02/2000")).toBeNull();
    expect(normalizarData("abc")).toBeNull();
  });
});

describe("lerLista", () => {
  const ok = "Maria Souza; 14/03/1992; 529.982.247-25; (11) 98888-7777; m@e.com; 20";
  it("lê linha de adulto, ignora cabeçalho e linhas vazias", () => {
    const r = lerLista(`nome; nascimento; cpf\n\n${ok}\n`, HOJE);
    expect(r.invalidas).toEqual([]);
    expect(r.validas).toHaveLength(1);
    expect(r.validas[0]).toMatchObject({ nome: "Maria Souza", nascimento: "1992-03-14", cpf: "52998224725", diaVencimento: 20 });
  });
  it("aceita colagem de planilha (TAB)", () => {
    expect(lerLista(ok.split(";").map((c) => c.trim()).join("\t"), HOJE).validas).toHaveLength(1);
  });
  it("menor exige responsável com CPF próprio e válido", () => {
    const menor = "Pedro Souza; 02/09/2015; ; ; ; 10";
    expect(lerLista(menor, HOJE).invalidas[0]?.erro).toMatch(/responsável/);
    const completo = `${menor}; Ana Souza; 529.982.247-25; (11) 97777-6666; a@e.com`;
    const r = lerLista(completo, HOJE);
    expect(r.invalidas).toEqual([]);
    expect(r.validas[0]?.responsavel?.cpf).toBe("52998224725");
  });
  it("recusa CPF repetido, dia fora de 1–31, nome sem sobrenome e erros nunca derrubam as outras linhas", () => {
    const r = lerLista([ok, ok, "Joao; 14/03/1992; 529.982.247-25; ; ; 20", "Jose Silva; 14/03/1992; 529.982.247-25; ; ; 40"].join("\n"), HOJE);
    expect(r.validas).toHaveLength(1);
    expect(r.invalidas.map((i) => i.linha)).toEqual([2, 3, 4]);
  });
});

describe("casarFoto", () => {
  const ls = [
    { linha: 1, nome: "Maria Souza Lima", cpf: "52998224725" },
    { linha: 2, nome: "João da Silva", cpf: "" },
    { linha: 3, nome: "João da Silva", cpf: "" },
    { linha: 4, nome: "Pedro Souza", cpf: "" },
  ];
  it("casa por CPF e por nome sem acento", async () => {
    const { casarFoto } = await import("./matricula-massa");
    expect(casarFoto("529.982.247-25.jpg", ls)).toBe(1);
    expect(casarFoto("52998224725.png", ls)).toBe(1);
    expect(casarFoto("MARIA souza lima.JPG", ls)).toBe(1);
    expect(casarFoto("pedro_souza.jpeg", ls)).toBe(4);
  });
  it("nome repetido ou desconhecido não casa", async () => {
    const { casarFoto } = await import("./matricula-massa");
    expect(casarFoto("joao da silva.jpg", ls)).toBeNull();
    expect(casarFoto("ninguem.jpg", ls)).toBeNull();
  });
  it("tolera sufixo de cópia e nome do meio faltando, só se for único", async () => {
    const { casarFoto } = await import("./matricula-massa");
    expect(casarFoto("Maria Souza Lima (1).jpg", ls)).toBe(1);
    expect(casarFoto("Maria Lima.jpg", ls)).toBe(1);
    expect(casarFoto("Pedro.jpg", ls)).toBeNull();
  });
});
