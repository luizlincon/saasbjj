import { describe, expect, it, vi } from "vitest";
import type { CanalEnvio, MensagemEnvio } from "@/lib/avisos/tipos";
import { ehChaveDeAviso, estadoDasChaves, GRUPOS_DE_CHAVES, TODAS_AS_CHAVES } from "@/lib/avisos/chaves";
import { rotuloTipo } from "@/lib/avisos/rotulos";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { avisoDoDonoComChave, chaveLigada, definirChaves, lerChaves, tiposDesligados } from "./chaves.server";
import { enviarPendentes } from "./enviar.server";

const DENTRO = new Date("2026-11-03T15:00:00Z"); // 12:00 BRT

describe("chaves de avisos (lib)", () => {
  it("sem linha no banco, tudo ligado", () => {
    const e = estadoDasChaves([]);
    expect(TODAS_AS_CHAVES.every((c) => e[c])).toBe(true);
  });
  it("linha desligada derruba só aquela chave; chave desconhecida é ignorada", () => {
    const e = estadoDasChaves([{ chave: "ausencia", ligado: false }, { chave: "inventada", ligado: false }]);
    expect(e.ausencia).toBe(false);
    expect(e.atraso).toBe(true);
    expect(ehChaveDeAviso("inventada")).toBe(false);
  });
  it("não há chave repetida e todo tipo da fila tem chave (os do dono são extras)", () => {
    expect(new Set(TODAS_AS_CHAVES).size).toBe(TODAS_AS_CHAVES.length);
    const tiposDaFila = TODAS_AS_CHAVES.filter((c) => c !== "loja_dono" && c !== "matricula_dono" && c !== "pagamento_solto_dono");
    for (const t of tiposDaFila) expect(rotuloTipo(t as never)).toBeTruthy(); // quem tem rótulo é tipo da fila
    expect(GRUPOS_DE_CHAVES.flatMap((g) => g.chaves).length).toBe(TODAS_AS_CHAVES.length);
    expect(tiposDaFila).toHaveLength(15);
  });
});

describe("lerChaves / tiposDesligados", () => {
  it("lê as linhas do banco", async () => {
    const f = fakeSupabase({ avisos_chaves: { data: [{ chave: "ausencia", ligado: false }, { chave: "atraso", ligado: true }] } });
    expect(await tiposDesligados(f.cliente)).toEqual(["ausencia"]);
  });
  it("migration pendente (tabela ausente): tudo ligado", async () => {
    const f = fakeSupabase({ avisos_chaves: { error: { code: "PGRST205" } } });
    expect(await tiposDesligados(f.cliente)).toEqual([]);
  });
  it("outro erro propaga em lerChaves e a chave do dono vira desligada", async () => {
    const f = fakeSupabase({ avisos_chaves: { error: { code: "XX000", message: "boom" } } });
    await expect(lerChaves(f.cliente)).rejects.toBeTruthy();
    const silencio = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await chaveLigada(f.cliente, "loja_dono")).toBe(false);
    silencio.mockRestore();
  });
});

describe("definirChaves", () => {
  it("grava só chaves conhecidas, com quem mudou", async () => {
    const f = fakeSupabase({ avisos_chaves: {} });
    await definirChaves(f.cliente, ["ausencia", "atraso", "inventada", "ausencia"], false, "u1", new Date("2026-12-08T10:00:00Z"));
    const linhas = gravou(f.chamadas, "avisos_chaves", "upsert")[0]!.args[0] as Record<string, unknown>[];
    expect(linhas.map((l) => l["chave"])).toEqual(["ausencia", "atraso"]);
    expect(linhas.every((l) => l["ligado"] === false && l["updated_by"] === "u1")).toBe(true);
  });
  it("só chaves inválidas: recusa", async () => {
    await expect(definirChaves(fakeSupabase({}).cliente, ["x"], true, null)).rejects.toThrow();
  });
});

describe("avisoDoDonoComChave", () => {
  it("chave desligada: não envia; ligada: envia; sem aviso de origem: null", async () => {
    const avisar = vi.fn(async () => {});
    const desligada = fakeSupabase({ avisos_chaves: { data: [{ chave: "loja_dono", ligado: false }] } });
    await avisoDoDonoComChave(desligada.cliente, "loja_dono", avisar)!("oi", "k");
    expect(avisar).not.toHaveBeenCalled();
    const ligada = fakeSupabase({ avisos_chaves: { data: [] } });
    await avisoDoDonoComChave(ligada.cliente, "loja_dono", avisar)!("oi", "k");
    expect(avisar).toHaveBeenCalledWith("oi", "k");
    expect(avisoDoDonoComChave(ligada.cliente, "loja_dono", null)).toBeNull();
  });
});

describe("enviarPendentes com chaves", () => {
  const linha = (tipo: string) => ({ id: "n1", canal: "whatsapp", destino: "5511999998888", assunto: null, texto: "oi", template_key: tipo, variaveis: {}, charge_id: null, tentativas: 0, tipo });
  const canal = () => ({ enviar: vi.fn(async (_m: MensagemEnvio) => ({ ok: true, idExterno: "W1" })) }) satisfies CanalEnvio;

  it("tira do lote o tipo desligado (consulta e filtro) e não chama o provedor", async () => {
    const whatsapp = canal();
    const f = fakeSupabase({
      avisos_chaves: { data: [{ chave: "ausencia", ligado: false }] },
      notificacoes: (m) => (m.includes("update") ? { data: [{ id: "n1" }] } : { data: [linha("ausencia")] }),
    });
    const r = await enviarPendentes({ supabase: f.cliente, whatsapp, email: null, agora: DENTRO });
    expect(gravou(f.chamadas, "notificacoes", "not").map((c) => c.args)).toEqual([["tipo", "in", "(ausencia)"]]);
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(r.enviadas).toBe(0);
  });
  it("tipo ligado segue saindo, sem filtro extra", async () => {
    const whatsapp = canal();
    const f = fakeSupabase({
      avisos_chaves: { data: [{ chave: "ausencia", ligado: false }] },
      notificacoes: (m) => (m.includes("update") ? { data: [{ id: "n1" }] } : { data: [linha("vencimento")] }),
    });
    const r = await enviarPendentes({ supabase: f.cliente, whatsapp, email: null, agora: DENTRO });
    expect(whatsapp.enviar).toHaveBeenCalledTimes(1);
    expect(r.enviadas).toBe(1);
  });
  it("todas as chaves ligadas: nenhum filtro `not` na consulta", async () => {
    const f = fakeSupabase({ avisos_chaves: { data: [] }, notificacoes: (m) => (m.includes("update") ? { data: [] } : { data: [] }) });
    await enviarPendentes({ supabase: f.cliente, whatsapp: canal(), email: null, agora: DENTRO });
    expect(gravou(f.chamadas, "notificacoes", "not")).toHaveLength(0);
  });
});
