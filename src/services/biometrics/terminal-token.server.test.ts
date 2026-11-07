import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { emitirTokenTerminalInternal } from "./terminal-token.server";

const ctx = (cliente: never) => ({ supabase: cliente, userId: "u1" });
const AGORA = 1_000_000;

describe("emitirTokenTerminalInternal", () => {
  it.each(["admin", "admin_master", "teacher"])("papel_%s_recebe_token_valido_para_terminal_01", async (role) => {
    const { cliente } = fakeSupabase({ user_roles: { data: { role } } });
    const r = await emitirTokenTerminalInternal(ctx(cliente), { agoraSeg: AGORA, segredo: "segredo" });
    expect(r.expiraEm).toBe(AGORA + 43200);
    expect(r.token).toMatch(new RegExp(`^v1\\.terminal-01\\.${AGORA + 43200}\\.[0-9a-f]{64}$`));
  });

  it("consulta_so_os_papeis_permitidos", async () => {
    const { cliente, chamadas } = fakeSupabase({ user_roles: { data: { role: "teacher" } } });
    await emitirTokenTerminalInternal(ctx(cliente), { agoraSeg: AGORA, segredo: "segredo" });
    const [filtro] = gravou(chamadas, "user_roles", "in");
    expect(filtro?.args).toEqual(["role", ["admin", "admin_master", "teacher"]]);
  });

  it("papel_sem_permissao_e_recusado", async () => {
    const { cliente } = fakeSupabase({ user_roles: { data: null } });
    await expect(
      emitirTokenTerminalInternal(ctx(cliente), { agoraSeg: AGORA, segredo: "segredo" }),
    ).rejects.toThrow(/permiss/i);
  });

  it("sem_segredo_configurado_falha_com_mensagem_clara", async () => {
    const { cliente } = fakeSupabase({ user_roles: { data: { role: "admin" } } });
    await expect(
      emitirTokenTerminalInternal(ctx(cliente), { agoraSeg: AGORA, segredo: undefined }),
    ).rejects.toThrow(/n[aã]o configurad/i);
  });
});
