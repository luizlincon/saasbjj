import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { emitirTokenTerminalInternal } from "./terminal-token.server";

const ctx = (cliente: never) => ({ supabase: cliente, userId: "u1" });
const AGORA = 1_000_000;
const ACADEMIA = "00000000-0000-0000-0000-000000000001";

describe("emitirTokenTerminalInternal", () => {
  it("com_permissao_de_terminal_recebe_token_valido_para_terminal_01", async () => {
    const { cliente } = fakeSupabase({ "rpc:tem_permissao": { data: true } });
    const r = await emitirTokenTerminalInternal(ctx(cliente), { agoraSeg: AGORA, segredo: "segredo", academiaId: ACADEMIA });
    expect(r.expiraEm).toBe(AGORA + 43200);
    expect(r.token).toMatch(new RegExp(`^v2\\.00000000000000000000000000000001\\.terminal-01\\.${AGORA + 43200}\\.[0-9a-f]{64}$`));
  });

  it("confere_a_permissao_de_terminal_no_banco", async () => {
    const { cliente, chamadas } = fakeSupabase({ "rpc:tem_permissao": { data: true } });
    await emitirTokenTerminalInternal(ctx(cliente), { agoraSeg: AGORA, segredo: "segredo", academiaId: ACADEMIA });
    expect(gravou(chamadas, "rpc:tem_permissao", "rpc")[0]?.args).toEqual([{ _permissao: "terminal" }]);
  });

  it("papel_sem_permissao_e_recusado", async () => {
    const { cliente } = fakeSupabase({ "rpc:tem_permissao": { data: false } });
    await expect(
      emitirTokenTerminalInternal(ctx(cliente), { agoraSeg: AGORA, segredo: "segredo", academiaId: ACADEMIA }),
    ).rejects.toThrow(/permiss/i);
  });

  it("sem_segredo_configurado_falha_com_mensagem_clara", async () => {
    const { cliente } = fakeSupabase({ "rpc:tem_permissao": { data: true } });
    await expect(
      emitirTokenTerminalInternal(ctx(cliente), { agoraSeg: AGORA, segredo: undefined, academiaId: ACADEMIA }),
    ).rejects.toThrow(/n[aã]o configurad/i);
  });
});
