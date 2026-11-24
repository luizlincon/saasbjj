import { describe, expect, it } from "vitest";
import { FILTROS_VAZIOS, contarBiometria, contarPorStatus, situacaoBiometria, ehRecente, filtrarAlunos, haFiltroAtivo, idadeEm, ordenarAlunos, type AlunoDaLista, type Filtros } from "./alunos-filtros";

const HOJE = "2026-11-24";

const al = (o: Partial<AlunoDaLista> & { id: string }): AlunoDaLista => ({
  full_name: `Aluno ${o.id}`,
  phone: null,
  email: null,
  birth_date: "1995-06-15",
  status: "ativo",
  belt: "branca",
  degree: 0,
  is_minor: false,
  photo_url: null,
  created_at: "2026-08-10T15:00:00Z",
  responsaveis: [],
  biometria: "nenhuma",
  ...o,
});
const f = (o: Partial<Filtros>): Filtros => ({ ...FILTROS_VAZIOS, ...o });
const ids = (l: AlunoDaLista[]) => l.map((a) => a.id);

describe("idadeEm", () => {
  it("conta o aniversário só depois de passar", () => {
    expect(idadeEm("2010-11-24", HOJE)).toBe(16); // faz hoje
    expect(idadeEm("2010-11-25", HOJE)).toBe(15); // amanhã
    expect(idadeEm("2026-11-25", HOJE)).toBeNull(); // nascimento no futuro
    expect(idadeEm(null, HOJE)).toBeNull();
    expect(idadeEm("lixo", HOJE)).toBeNull();
  });
});

describe("filtrarAlunos: status", () => {
  const lista = [al({ id: "a" }), al({ id: "b", status: "inativo" }), al({ id: "c", status: "inadimplente" }), al({ id: "d", status: "ativo" })];
  it("ativos, inativos e todos", () => {
    expect(ids(filtrarAlunos(lista, f({ status: "ativo" }), HOJE))).toEqual(["a", "d"]);
    expect(ids(filtrarAlunos(lista, f({ status: "inativo" }), HOJE))).toEqual(["b"]);
    expect(ids(filtrarAlunos(lista, f({}), HOJE))).toEqual(["a", "b", "c", "d"]);
  });
  it("contarPorStatus alimenta os números dos botões", () => {
    expect(contarPorStatus(lista)).toEqual({ todos: 4, ativo: 2, inativo: 1, inadimplente: 1 });
  });
});

describe("filtrarAlunos: recentes", () => {
  it("só quem se cadastrou nos últimos 30 dias (dia de Brasília)", () => {
    const lista = [
      al({ id: "hoje", created_at: "2026-11-24T14:00:00Z" }),
      al({ id: "30d", created_at: "2026-10-25T14:00:00Z" }),
      al({ id: "31d", created_at: "2026-10-24T14:00:00Z" }),
      al({ id: "futuro", created_at: "2026-11-30T14:00:00Z" }),
    ];
    expect(ids(filtrarAlunos(lista, f({ recentes: true }), HOJE))).toEqual(["hoje", "30d"]);
  });
  it("cadastro às 22h em Brasília já é do dia certo, não do UTC seguinte", () => {
    expect(ehRecente({ created_at: "2026-11-25T01:30:00Z" }, "2026-11-24")).toBe(true); // 22h30 de 24/11 em Brasília
  });
});

describe("filtrarAlunos: idade", () => {
  const lista = [
    al({ id: "k", birth_date: "2018-03-01" }), // 8
    al({ id: "t", birth_date: "2010-01-01" }), // 16
    al({ id: "j", birth_date: "2000-01-01" }), // 26
    al({ id: "a", birth_date: "1990-01-01" }), // 36
    al({ id: "v", birth_date: "1970-01-01" }), // 56
    al({ id: "sem", birth_date: null }),
  ];
  it("cada faixa pega só a sua gente; quem não tem nascimento não entra em faixa nenhuma", () => {
    expect(ids(filtrarAlunos(lista, f({ idade: "kids" }), HOJE))).toEqual(["k"]);
    expect(ids(filtrarAlunos(lista, f({ idade: "teen" }), HOJE))).toEqual(["t"]);
    expect(ids(filtrarAlunos(lista, f({ idade: "jovem" }), HOJE))).toEqual(["j"]);
    expect(ids(filtrarAlunos(lista, f({ idade: "adulto" }), HOJE))).toEqual(["a"]);
    expect(ids(filtrarAlunos(lista, f({ idade: "veterano" }), HOJE))).toEqual(["v"]);
    expect(ids(filtrarAlunos(lista, f({ idade: "todas" }), HOJE))).toHaveLength(6);
  });
  it("limites: faz 13 amanhã ainda é kids; faz 13 hoje já é adolescente; 17 vira 18 no aniversário", () => {
    const l = [
      al({ id: "12", birth_date: "2013-11-25" }), // 12 anos (faz 13 amanhã)
      al({ id: "13", birth_date: "2013-11-24" }), // 13 anos hoje
      al({ id: "17", birth_date: "2008-11-25" }), // 17 anos (faz 18 amanhã)
      al({ id: "18", birth_date: "2008-11-24" }), // 18 anos hoje
    ];
    expect(ids(filtrarAlunos(l, f({ idade: "kids" }), HOJE))).toEqual(["12"]);
    expect(ids(filtrarAlunos(l, f({ idade: "teen" }), HOJE))).toEqual(["13", "17"]);
    expect(ids(filtrarAlunos(l, f({ idade: "jovem" }), HOJE))).toEqual(["18"]);
  });
});

describe("filtrarAlunos: faixa", () => {
  const lista = [al({ id: "b", belt: "branca" }), al({ id: "z", belt: "azul" }), al({ id: "r", belt: "roxa" })];
  it("várias faixas marcadas ao mesmo tempo (ou)", () => {
    expect(ids(filtrarAlunos(lista, f({ faixas: ["azul", "roxa"] }), HOJE))).toEqual(["z", "r"]);
    expect(ids(filtrarAlunos(lista, f({ faixas: [] }), HOJE))).toHaveLength(3);
  });
});

describe("filtrarAlunos: busca", () => {
  const lista = [
    al({ id: "1", full_name: "João Álvares", phone: "(61) 99441-5050", email: "joao@x.com" }),
    al({ id: "2", full_name: "Apolo Sugahara", is_minor: true, responsaveis: [{ nome: "Maria Luísa", email: "luisa.sugahara@gmail.com", pagador: true }] }),
    al({ id: "3", full_name: "Beatriz", phone: "61988887777" }),
  ];
  it("ignora acento e maiúscula", () => {
    expect(ids(filtrarAlunos(lista, f({ termo: "joao alvares" }), HOJE))).toEqual(["1"]);
    expect(ids(filtrarAlunos(lista, f({ termo: "ÁLVARES" }), HOJE))).toEqual(["1"]);
  });
  it("acha pelo e-mail do aluno e pelo do responsável", () => {
    expect(ids(filtrarAlunos(lista, f({ termo: "joao@x" }), HOJE))).toEqual(["1"]);
    expect(ids(filtrarAlunos(lista, f({ termo: "sugahara@gmail" }), HOJE))).toEqual(["2"]);
  });
  it("acha o menor pelo nome do responsável", () => {
    expect(ids(filtrarAlunos(lista, f({ termo: "maria luisa" }), HOJE))).toEqual(["2"]);
  });
  it("telefone casa pelos dígitos, com ou sem máscara; poucos dígitos não casam tudo", () => {
    expect(ids(filtrarAlunos(lista, f({ termo: "99441-5050" }), HOJE))).toEqual(["1"]);
    expect(ids(filtrarAlunos(lista, f({ termo: "61988887777" }), HOJE))).toEqual(["3"]);
    expect(ids(filtrarAlunos(lista, f({ termo: "9" }), HOJE))).toEqual([]);
  });
});

describe("filtros combinados", () => {
  it("todos valem ao mesmo tempo (e)", () => {
    const lista = [
      al({ id: "ok", status: "ativo", belt: "azul", birth_date: "1990-01-01", created_at: "2026-11-10T12:00:00Z" }),
      al({ id: "inativo", status: "inativo", belt: "azul", birth_date: "1990-01-01", created_at: "2026-11-10T12:00:00Z" }),
      al({ id: "antigo", status: "ativo", belt: "azul", birth_date: "1990-01-01", created_at: "2026-01-10T12:00:00Z" }),
      al({ id: "branca", status: "ativo", belt: "branca", birth_date: "1990-01-01", created_at: "2026-11-10T12:00:00Z" }),
    ];
    expect(ids(filtrarAlunos(lista, f({ status: "ativo", recentes: true, idade: "adulto", faixas: ["azul"] }), HOJE))).toEqual(["ok"]);
  });
  it("haFiltroAtivo sabe quando há algo para limpar", () => {
    expect(haFiltroAtivo(FILTROS_VAZIOS)).toBe(false);
    expect(haFiltroAtivo(f({ termo: " " }))).toBe(false);
    expect(haFiltroAtivo(f({ recentes: true }))).toBe(true);
    expect(haFiltroAtivo(f({ faixas: ["azul"] }))).toBe(true);
  });
});

describe("ordenarAlunos", () => {
  const lista = [
    al({ id: "b", full_name: "Bruno", birth_date: "2000-01-01", created_at: "2026-02-01T00:00:00Z" }),
    al({ id: "a", full_name: "Ana", birth_date: "1980-01-01", created_at: "2026-09-01T00:00:00Z" }),
    al({ id: "sem", full_name: "Zeca", birth_date: null, created_at: "2026-05-01T00:00:00Z" }),
    al({ id: "e", full_name: "Álvaro", birth_date: "2015-01-01", created_at: "2026-11-01T00:00:00Z" }),
  ];
  it("por nome ignora acento na ordem do português", () => {
    expect(ids(ordenarAlunos(lista, "nome", HOJE))).toEqual(["e", "a", "b", "sem"]);
  });
  it("mais recentes primeiro", () => {
    expect(ids(ordenarAlunos(lista, "recentes", HOJE))).toEqual(["e", "a", "sem", "b"]);
  });
  it("idade: quem não tem nascimento fica no fim nas duas direções", () => {
    expect(ids(ordenarAlunos(lista, "idade_asc", HOJE))).toEqual(["e", "b", "a", "sem"]);
    expect(ids(ordenarAlunos(lista, "idade_desc", HOJE))).toEqual(["a", "b", "e", "sem"]);
  });
  it("não altera a lista original", () => {
    const antes = ids(lista);
    ordenarAlunos(lista, "idade_asc", HOJE);
    expect(ids(lista)).toEqual(antes);
  });
});

describe("leitor facial", () => {
  it("situacaoBiometria: só conta como cadastrada com perfil ativo E consentimento", () => {
    expect(situacaoBiometria(null)).toBe("nenhuma");
    expect(situacaoBiometria({ active: true, consent_given: true, status: "ativo" })).toBe("cadastrada");
    expect(situacaoBiometria({ active: true, consent_given: false, status: "ativo" })).toBe("nenhuma");
    expect(situacaoBiometria({ active: false, consent_given: true, status: "desativado" })).toBe("desativada");
    expect(situacaoBiometria({ active: false, consent_given: true, status: "pendente_recadastro" })).toBe("pendente");
  });

  const lista = [
    al({ id: "com", biometria: "cadastrada" }),
    al({ id: "nunca", biometria: "nenhuma" }),
    al({ id: "off", biometria: "desativada" }),
    al({ id: "redo", biometria: "pendente" }),
  ];
  it("com leitor: só quem está cadastrado; sem leitor: todo o resto (inclui desativado e a recadastrar)", () => {
    expect(ids(filtrarAlunos(lista, f({ biometria: "com" }), HOJE))).toEqual(["com"]);
    expect(ids(filtrarAlunos(lista, f({ biometria: "sem" }), HOJE))).toEqual(["nunca", "off", "redo"]);
    expect(ids(filtrarAlunos(lista, f({ biometria: "todos" }), HOJE))).toHaveLength(4);
  });
  it("combina com os outros filtros e conta para o botão de limpar", () => {
    const l = [al({ id: "a", biometria: "nenhuma", status: "ativo" }), al({ id: "b", biometria: "nenhuma", status: "inativo" }), al({ id: "c", biometria: "cadastrada", status: "ativo" })];
    expect(ids(filtrarAlunos(l, f({ biometria: "sem", status: "ativo" }), HOJE))).toEqual(["a"]);
    expect(haFiltroAtivo(f({ biometria: "sem" }))).toBe(true);
  });
  it("contarBiometria alimenta os números dos botões", () => {
    expect(contarBiometria(lista)).toEqual({ com: 1, sem: 3 });
  });
});
