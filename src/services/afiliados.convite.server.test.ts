import { beforeEach as antesDeCada } from "vitest";
import { definirAcademiaParaTeste } from "@/lib/tenant.server";
import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import {
  cadastrarPorConvite,
  conferirConvite,
  criarConvite,
  decidirCadastro,
  definirAtivo,
  listarConvites,
  painelDoAfiliado,
  registrarCliqueSemFalhar,
  registrarIndicacao,
  revogarConvite,
} from "./afiliados.server";

antesDeCada(() => definirAcademiaParaTeste("a0000000-0000-0000-0000-000000000001"));

const T1 = "a".repeat(64);
const T2 = "b".repeat(64);
const AGORA = new Date("2026-12-10T12:00:00Z");
const FUTURO = "2026-12-20T12:00:00.000Z";
const PASSADO = "2026-12-01T12:00:00.000Z";

const convite = (sobre = {}) => ({ id: "cv1", token: T1, nota: "Zé", percentual: 12, expira_em: FUTURO, usado_em: null, revogado_em: null, afiliado_id: null, created_at: "2026-12-09T00:00:00Z", ...sobre });
const aprovado = (sobre = {}) => ({ id: "af1", nome: "Maria Souza", cpf: "52998224725", telefone: "61988887777", codigo: "MARIA1", percentual: 10, ativo: true, situacao: "aprovado", token_painel: T2, ...sobre });

const mem = (bd: Tabelas, cliques: Array<{ out_afiliado_id: string; out_pessoas: number; out_visitas: number }> = []) =>
  memSupabase(bd, {
    unico: { afiliados: [["codigo"], ["cpf"]], afiliado_cliques: [["afiliado_id", "visitante"]], afiliado_indicacoes: [["student_id"]] },
    aoInserir: (tabela, linha) => {
      if (tabela === "afiliados") {
        linha["percentual"] ??= 10;
        linha["situacao"] ??= "aprovado";
        linha["ativo"] ??= true;
        linha["token_painel"] ??= "c".repeat(64);
      }
      if (tabela === "afiliado_indicacoes") linha["status"] ??= "aguardando";
    },
    rpc: { afiliado_cliques_resumo: () => cliques },
  }).cliente as never;

const DADOS = { nome: "João da Silva", cpf: "111.444.777-35", telefone: "(61) 98888-0000", email: "joao@exemplo.com", pixTipo: "EMAIL" as const, pixChave: "joao@exemplo.com" };

describe("convites", () => {
  it("cria com o percentual pedido, lista só os que ainda valem e revoga", async () => {
    const bd: Tabelas = { afiliado_convites: [convite({ id: "velho", expira_em: PASSADO }), convite({ id: "usado", usado_em: PASSADO }), convite({ id: "rev", revogado_em: PASSADO })] };
    const c = mem(bd);
    // memSupabase não aplica defaults de token/expiração: o teste de criação confere só o que o servidor manda.
    const novo = await criarConvite(c, { nota: "  Para o Zé  ", percentual: 15, por: "u1" });
    expect(novo.percentual).toBe(15);
    expect(bd["afiliado_convites"]!.at(-1)).toMatchObject({ nota: "Para o Zé", percentual: 15, criado_por: "u1" });
    bd["afiliado_convites"]!.push(convite({ id: "bom" }));
    expect((await listarConvites(c, AGORA)).map((x) => x.id)).toEqual(["bom"]);
    await revogarConvite(c, "bom");
    expect(await listarConvites(c, AGORA)).toEqual([]);
    await expect(revogarConvite(c, "usado")).rejects.toThrow(/já foi usado/);
  });

  it("percentual fora de 0–100 é recusado", async () => {
    await expect(criarConvite(mem({}), { percentual: 0, por: null })).rejects.toThrow(/entre 0 e 100/);
    await expect(criarConvite(mem({}), { percentual: 101, por: null })).rejects.toThrow(/entre 0 e 100/);
  });

  it("conferir: vale só se existe, não foi usado, revogado nem venceu (sem dizer o motivo)", async () => {
    const bd: Tabelas = { afiliado_convites: [convite()] };
    expect(await conferirConvite(mem(bd), T1, AGORA)).toEqual({ valido: true, nota: "Zé" });
    expect(await conferirConvite(mem(bd), T2, AGORA)).toEqual({ valido: false });
    expect(await conferirConvite(mem(bd), "curto", AGORA)).toEqual({ valido: false });
    for (const sobre of [{ usado_em: PASSADO }, { revogado_em: PASSADO }, { expira_em: PASSADO }]) {
      expect(await conferirConvite(mem({ afiliado_convites: [convite(sobre)] }), T1, AGORA)).toEqual({ valido: false });
    }
  });
});

describe("cadastrarPorConvite", () => {
  it("cria o afiliado PENDENTE e INATIVO, com o percentual do convite, e gasta o convite", async () => {
    const bd: Tabelas = { afiliados: [], afiliado_convites: [convite()] };
    const r = await cadastrarPorConvite(mem(bd), T1, DADOS, Math.random, AGORA);
    expect(r.tokenPainel).toMatch(/^[a-f0-9]{64}$/);
    expect(bd["afiliados"]![0]).toMatchObject({ nome: "João da Silva", cpf: "11144477735", situacao: "pendente", ativo: false, origem: "convite", percentual: 12, pix_chave: "joao@exemplo.com" });
    expect(bd["afiliado_convites"]![0]).toMatchObject({ usado_em: AGORA.toISOString(), afiliado_id: bd["afiliados"]![0]!["id"] });
  });

  it("convite de uso único: o segundo cadastro com o mesmo link é recusado", async () => {
    const bd: Tabelas = { afiliados: [], afiliado_convites: [convite()] };
    await cadastrarPorConvite(mem(bd), T1, DADOS, Math.random, AGORA);
    await expect(cadastrarPorConvite(mem(bd), T1, { ...DADOS, cpf: "52998224725" }, Math.random, AGORA)).rejects.toThrow(/não é mais válido/);
    expect(bd["afiliados"]).toHaveLength(1);
  });

  it("link de várias pessoas: cada cadastro vira um afiliado com código próprio e o convite NÃO é gasto", async () => {
    const bd: Tabelas = { afiliados: [], afiliado_convites: [convite({ multiuso: true })] };
    const a = await cadastrarPorConvite(mem(bd), T1, DADOS, Math.random, AGORA);
    const b = await cadastrarPorConvite(mem(bd), T1, { ...DADOS, nome: "Maria Externa", cpf: "52998224725", pixChave: "maria@exemplo.com" }, Math.random, AGORA);
    expect(a.tokenPainel).toMatch(/^[a-f0-9]{64}$/); // (o banco de teste dá o mesmo token a todos; no real é aleatório por linha)
    expect(b.tokenPainel).toMatch(/^[a-f0-9]{64}$/);
    expect(bd["afiliados"]).toHaveLength(2);
    expect(new Set(bd["afiliados"]!.map((x) => x["codigo"])).size).toBe(2);
    expect(bd["afiliados"]![1]).toMatchObject({ situacao: "pendente", ativo: false, percentual: 12 });
    expect(bd["afiliado_convites"]![0]!["usado_em"]).toBeNull();
    // a mesma pessoa (CPF) não se cadastra duas vezes
    await expect(cadastrarPorConvite(mem(bd), T1, DADOS, Math.random, AGORA)).rejects.toThrow(/Já existe um afiliado com este CPF/);
    expect(bd["afiliados"]).toHaveLength(2);
  });

  it("link de várias pessoas vencido ou revogado não cadastra ninguém; sem Pix também recusa", async () => {
    for (const sobre of [{ expira_em: PASSADO }, { revogado_em: PASSADO }]) {
      const bd: Tabelas = { afiliados: [], afiliado_convites: [convite({ multiuso: true, ...sobre })] };
      await expect(cadastrarPorConvite(mem(bd), T1, DADOS, Math.random, AGORA)).rejects.toThrow(/não é mais válido/);
      expect(bd["afiliados"]).toHaveLength(0);
    }
    const bd: Tabelas = { afiliados: [], afiliado_convites: [convite({ multiuso: true })] };
    await expect(cadastrarPorConvite(mem(bd), T1, { ...DADOS, pixChave: " " }, Math.random, AGORA)).rejects.toThrow(/Pix/);
  });

  it("criar link de várias pessoas marca multiuso e vale 30 dias", async () => {
    const bd: Tabelas = { afiliado_convites: [] };
    await criarConvite(mem(bd), { nota: "Parceiros", multiuso: true, por: "u1" }, AGORA);
    expect(bd["afiliado_convites"]![0]).toMatchObject({ multiuso: true, expira_em: "2027-01-09T12:00:00.000Z" });
  });

  it("convite vencido, revogado ou inexistente não cadastra ninguém", async () => {
    for (const sobre of [{ expira_em: PASSADO }, { revogado_em: PASSADO }]) {
      const bd: Tabelas = { afiliados: [], afiliado_convites: [convite(sobre)] };
      await expect(cadastrarPorConvite(mem(bd), T1, DADOS, Math.random, AGORA)).rejects.toThrow(/não é mais válido/);
      expect(bd["afiliados"]).toHaveLength(0);
    }
    await expect(cadastrarPorConvite(mem({ afiliados: [], afiliado_convites: [] }), "x", DADOS)).rejects.toThrow(/não é válido/);
  });

  it("dado inválido (CPF, Pix ausente) devolve o convite para tentar de novo", async () => {
    const bd: Tabelas = { afiliados: [], afiliado_convites: [convite()] };
    await expect(cadastrarPorConvite(mem(bd), T1, { ...DADOS, cpf: "111.111.111-11" }, Math.random, AGORA)).rejects.toThrow(/CPF/);
    expect(bd["afiliado_convites"]![0]!["usado_em"]).toBeNull();
    await expect(cadastrarPorConvite(mem(bd), T1, { ...DADOS, pixChave: "  " }, Math.random, AGORA)).rejects.toThrow(/Pix/);
    expect(bd["afiliado_convites"]![0]!["usado_em"]).toBeNull();
    // e agora o cadastro certo funciona com o mesmo link
    await cadastrarPorConvite(mem(bd), T1, DADOS, Math.random, AGORA);
    expect(bd["afiliados"]).toHaveLength(1);
  });

  it("CPF que já é afiliado: recusa e devolve o convite", async () => {
    const bd: Tabelas = { afiliados: [aprovado({ cpf: "11144477735" })], afiliado_convites: [convite()] };
    await expect(cadastrarPorConvite(mem(bd), T1, DADOS, Math.random, AGORA)).rejects.toThrow(/Já existe um afiliado com este CPF/);
    expect(bd["afiliado_convites"]![0]!["usado_em"]).toBeNull();
  });

  it("o link de indicação de quem está pendente NÃO conta indicação até a aprovação", async () => {
    const bd: Tabelas = { afiliados: [], afiliado_convites: [convite()], enrollments: [{ id: "e1", student_id: "s1" }], afiliado_indicacoes: [] };
    await cadastrarPorConvite(mem(bd), T1, DADOS, Math.random, AGORA);
    const codigo = String(bd["afiliados"]![0]!["codigo"]);
    const r = await registrarIndicacao(mem(bd), { codigo, studentId: "s1", enrollmentId: "e1", chargeId: "c1", cpfs: [], telefones: [] });
    expect(r).toEqual({ registrada: false, motivo: "codigo_invalido" });
  });
});

describe("decidirCadastro e definirAtivo", () => {
  const pendente = () => aprovado({ situacao: "pendente", ativo: false });

  it("aprovar liga o afiliado e registra quem decidiu", async () => {
    const bd: Tabelas = { afiliados: [pendente()] };
    await decidirCadastro(mem(bd), { id: "af1", decisao: "aprovar", por: "admin1" });
    expect(bd["afiliados"]![0]).toMatchObject({ situacao: "aprovado", ativo: true, decidido_por: "admin1" });
  });

  it("recusar exige motivo, desliga e guarda o motivo", async () => {
    const bd: Tabelas = { afiliados: [pendente()] };
    await expect(decidirCadastro(mem(bd), { id: "af1", decisao: "recusar", motivo: " ", por: null })).rejects.toThrow(/motivo/);
    await decidirCadastro(mem(bd), { id: "af1", decisao: "recusar", motivo: "CPF não confere", por: "admin1" });
    expect(bd["afiliados"]![0]).toMatchObject({ situacao: "recusado", ativo: false, motivo_recusa: "CPF não confere" });
  });

  it("só decide uma vez (aprovado não vira recusado por clique repetido)", async () => {
    const bd: Tabelas = { afiliados: [pendente()] };
    await decidirCadastro(mem(bd), { id: "af1", decisao: "aprovar", por: null });
    await expect(decidirCadastro(mem(bd), { id: "af1", decisao: "recusar", motivo: "tarde demais", por: null })).rejects.toThrow(/já foi decidido/);
    expect(bd["afiliados"]![0]!["situacao"]).toBe("aprovado");
  });

  it("o interruptor 'Ativo' nunca liga quem está pendente ou recusado, mas desliga qualquer um", async () => {
    for (const situacao of ["pendente", "recusado"]) {
      const bd: Tabelas = { afiliados: [aprovado({ situacao, ativo: false })] };
      await expect(definirAtivo(mem(bd), "af1", true)).rejects.toThrow(/não foi aprovado/);
      expect(bd["afiliados"]![0]!["ativo"]).toBe(false);
    }
    const ok: Tabelas = { afiliados: [aprovado()] };
    await definirAtivo(mem(ok), "af1", false);
    expect(ok["afiliados"]![0]!["ativo"]).toBe(false);
    await definirAtivo(mem(ok), "af1", true);
    expect(ok["afiliados"]![0]!["ativo"]).toBe(true);
  });
});

describe("registrarCliqueSemFalhar", () => {
  const V = "visitante-12345";
  it("conta 1 por aparelho (o mesmo aparelho de novo não vira outra pessoa)", async () => {
    const bd: Tabelas = { afiliados: [aprovado()], afiliado_cliques: [] };
    await registrarCliqueSemFalhar(mem(bd), "maria1", V);
    await registrarCliqueSemFalhar(mem(bd), "MARIA1", V);
    await registrarCliqueSemFalhar(mem(bd), "MARIA1", "outro-visitante-99");
    expect(bd["afiliado_cliques"]).toHaveLength(2);
  });

  it("não conta para afiliado pendente, recusado, pausado ou inexistente, nem com visitante/código inválido", async () => {
    for (const a of [aprovado({ situacao: "pendente" }), aprovado({ situacao: "recusado" }), aprovado({ ativo: false })]) {
      const bd: Tabelas = { afiliados: [a], afiliado_cliques: [] };
      await registrarCliqueSemFalhar(mem(bd), "MARIA1", V);
      expect(bd["afiliado_cliques"]).toHaveLength(0);
    }
    const bd: Tabelas = { afiliados: [aprovado()], afiliado_cliques: [] };
    await registrarCliqueSemFalhar(mem(bd), "ZZZZZZ", V);
    await registrarCliqueSemFalhar(mem(bd), "MARIA1", "curto");
    await registrarCliqueSemFalhar(mem(bd), "MARIA1", "<script>alert(1)</script>");
    await registrarCliqueSemFalhar(mem(bd), null, V);
    expect(bd["afiliado_cliques"]).toHaveLength(0);
  });

  it("nunca lança, nem com erro de banco", async () => {
    const quebrado = { from: () => { throw new Error("boom"); } } as never;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(registrarCliqueSemFalhar(quebrado, "MARIA1", V)).resolves.toBeUndefined();
    log.mockRestore();
  });
});

describe("painelDoAfiliado", () => {
  const ind = (sobre = {}) => ({ afiliado_id: "af1", status: "aguardando", valor_comissao: null, created_at: "2026-12-05T10:00:00Z", students: { full_name: "Carlos Eduardo Lima" }, ...sobre });

  it("token inválido ou desconhecido: nada", async () => {
    const bd: Tabelas = { afiliados: [aprovado()] };
    expect(await painelDoAfiliado(mem(bd), "curto")).toBeNull();
    expect(await painelDoAfiliado(mem(bd), "d".repeat(64))).toBeNull();
  });

  it("mostra cliques, cadastros, quem comprou e a comissão; do aluno só o primeiro nome", async () => {
    const bd: Tabelas = {
      afiliados: [aprovado()],
      afiliado_indicacoes: [
        ind(),
        ind({ status: "liberada", valor_comissao: 15, students: { full_name: "Ana Paula Reis" } }),
        ind({ status: "paga", valor_comissao: 10, students: { full_name: "Bruno Alves" } }),
        ind({ status: "cancelada", valor_comissao: null, students: { full_name: "Cancelado Silva" } }),
        { ...ind(), afiliado_id: "outro", students: { full_name: "De Outro Afiliado" } },
      ],
    };
    const p = (await painelDoAfiliado(mem(bd, [{ out_afiliado_id: "af1", out_pessoas: 7, out_visitas: 9 }]), T2))!;
    expect(p.cliques).toEqual({ pessoas: 7, visitas: 9 });
    expect(p.resumo).toMatchObject({ indicados: 3, compraram: 2, aguardando: 1, aPagar: 15, pago: 10 });
    expect(p.indicacoes.map((i) => i.primeiroNome).sort()).toEqual(["Ana", "Bruno", "Carlos"]);
    expect(JSON.stringify(p)).not.toMatch(/Lima|Reis|Alves|Cancelado|Outro|cpf|52998224725|pix/i);
  });

  it("pendente e recusado não veem números (e o recusado vê o motivo)", async () => {
    const bd: Tabelas = { afiliados: [aprovado({ situacao: "pendente", ativo: false })], afiliado_indicacoes: [ind()] };
    const p = (await painelDoAfiliado(mem(bd, [{ out_afiliado_id: "af1", out_pessoas: 5, out_visitas: 5 }]), T2))!;
    expect(p).toMatchObject({ situacao: "pendente", cliques: { pessoas: 0, visitas: 0 }, indicacoes: [] });
    const r = (await painelDoAfiliado(mem({ afiliados: [aprovado({ situacao: "recusado", ativo: false, motivo_recusa: "Dados incompletos" })] }), T2))!;
    expect(r).toMatchObject({ situacao: "recusado", motivoRecusa: "Dados incompletos" });
  });

  it("sem a função de cliques (migration pendente) o painel abre com zeros", async () => {
    const cliente = memSupabase({ afiliados: [aprovado()], afiliado_indicacoes: [] }).cliente as never; // sem rpc
    const p = (await painelDoAfiliado(cliente, T2))!;
    expect(p.cliques).toEqual({ pessoas: 0, visitas: 0 });
  });
});
