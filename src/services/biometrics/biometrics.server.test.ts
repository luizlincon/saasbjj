import { describe, expect, it, vi } from "vitest";
import { deactivateBiometricsInternal, enrollFacialProfileInternal } from "./biometrics.server";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import type { Chamada } from "@/test/fake-supabase";
import { ErroVps } from "./vps-client.server";

const ALUNO = "3f2a4b6c-1d2e-4f3a-8b4c-5d6e7f8a9b0c";
const FOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]).toString("base64");

const admin = { user_roles: { data: { role: "admin" } } };
const aluno = { students: { data: { id: ALUNO, people_id: "p1", full_name: "Luis Ferreira" } } };
const perfil = { facial_profiles: { data: { id: "prof-1" } } };

function ctx(supabase: never) {
  return { supabase, userId: "admin-1", email: "admin@x.com" };
}

describe("enrollFacialProfileInternal", () => {
  const base = { studentId: ALUNO, termVersion: "v2-2026-vps-admin", photos: [FOTO, FOTO, FOTO], ip: "ip", userAgent: "ua" };

  it("todas_as_fotos_ok_grava_perfil_ativo_sem_descriptor", async () => {
    const { cliente, chamadas } = fakeSupabase({ ...admin, ...aluno, ...perfil });
    let n = 0;
    const vps = { enviar: vi.fn(async () => ({ rostos: ++n })), excluir: vi.fn(async () => ({ removidos: 0 })) };

    const r = await enrollFacialProfileInternal({ ...base, ctx: ctx(cliente), vps });

    expect(r).toMatchObject({ success: true, profileId: "prof-1", rostos: 3 });
    expect(vps.excluir).not.toHaveBeenCalled();

    const [consentimento] = gravou(chamadas, "facial_consents", "insert");
    expect(consentimento?.args[0]).toMatchObject({ student_id: ALUNO, term_version: "v2-2026-vps-admin", consent_given: true });

    const [upsert] = gravou(chamadas, "facial_profiles", "upsert");
    expect(upsert?.args[0]).toMatchObject({
      student_id: ALUNO,
      descriptor: null,
      active: true,
      consent_given: true,
      rostos: 3,
      engine: "arcface-vps",
    });
    // student_id é UNIQUE: recadastro precisa atualizar, não violar a constraint
    expect(upsert?.args[1]).toEqual({ onConflict: "student_id" });
    expect(gravou(chamadas, "biometric_audit_logs", "insert")).toHaveLength(1);
  });

  it("segunda_foto_falha_limpa_vps_e_nao_grava_nada_no_banco", async () => {
    const { cliente, chamadas } = fakeSupabase({ ...admin, ...aluno, ...perfil });
    let n = 0;
    const vps = {
      enviar: vi.fn(async () => {
        n += 1;
        if (n === 2) throw new ErroVps("nenhum_rosto");
        return { rostos: n };
      }),
      excluir: vi.fn(async () => ({ removidos: 1 })),
    };

    await expect(enrollFacialProfileInternal({ ...base, ctx: ctx(cliente), vps })).rejects.toMatchObject({
      codigo: "nenhum_rosto",
      foto: 2,
    });

    expect(vps.excluir).toHaveBeenCalledWith(ALUNO);
    expect(gravou(chamadas, "facial_consents", "insert")).toHaveLength(0);
    expect(gravou(chamadas, "facial_profiles", "upsert")).toHaveLength(0);
    expect(gravou(chamadas, "biometric_audit_logs", "insert")).toHaveLength(0);
  });

  it("menos_de_tres_fotos_e_recusado_sem_chamar_a_vps", async () => {
    const { cliente } = fakeSupabase({ ...admin, ...aluno, ...perfil });
    const vps = { enviar: vi.fn(), excluir: vi.fn() };
    await expect(
      enrollFacialProfileInternal({ ...base, photos: [FOTO, FOTO], ctx: ctx(cliente), vps: vps as never }),
    ).rejects.toMatchObject({ codigo: "quantidade_de_fotos_invalida" });
    expect(vps.enviar).not.toHaveBeenCalled();
  });

  it("nao_admin_e_recusado_sem_chamar_a_vps", async () => {
    const { cliente } = fakeSupabase({ user_roles: { data: null }, ...aluno });
    const vps = { enviar: vi.fn(), excluir: vi.fn() };
    await expect(
      enrollFacialProfileInternal({ ...base, ctx: ctx(cliente), vps: vps as never }),
    ).rejects.toThrow(/permiss/i);
    expect(vps.enviar).not.toHaveBeenCalled();
  });

  it("aluno_sem_people_id_e_recusado_sem_chamar_a_vps", async () => {
    const { cliente } = fakeSupabase({ ...admin, students: { data: { id: ALUNO, people_id: null, full_name: "X" } } });
    const vps = { enviar: vi.fn(), excluir: vi.fn() };
    await expect(
      enrollFacialProfileInternal({ ...base, ctx: ctx(cliente), vps: vps as never }),
    ).rejects.toThrow(/people_id|identifica/i);
    expect(vps.enviar).not.toHaveBeenCalled();
  });
});

describe("deactivateBiometricsInternal", () => {
  it("exclui_na_vps_e_depois_desativa_o_perfil", async () => {
    const { cliente, chamadas } = fakeSupabase({ ...admin });
    const vps = { excluir: vi.fn(async () => ({ removidos: 3 })) };

    const r = await deactivateBiometricsInternal(ctx(cliente), ALUNO, vps);

    expect(r).toEqual({ success: true });
    expect(vps.excluir).toHaveBeenCalledWith(ALUNO);
    const [atualizacao] = gravou(chamadas, "facial_profiles", "update");
    expect(atualizacao?.args[0]).toMatchObject({ active: false, status: "desativado", rostos: 0 });
    const [auditoria] = gravou(chamadas, "biometric_audit_logs", "insert");
    expect(auditoria?.args[0]).toMatchObject({ student_id: ALUNO, action: "deactivate" });
    expect(JSON.stringify(auditoria?.args[0])).toContain("3");
  });

  it("vps_fora_do_ar_nao_desativa_o_perfil_e_lanca", async () => {
    const { cliente, chamadas } = fakeSupabase({ ...admin });
    const vps = {
      excluir: vi.fn(async () => {
        throw new ErroVps("vps_indisponivel");
      }),
    };

    await expect(deactivateBiometricsInternal(ctx(cliente), ALUNO, vps)).rejects.toMatchObject({
      codigo: "vps_indisponivel",
    });
    expect(gravou(chamadas, "facial_profiles", "update")).toHaveLength(0);
    expect(gravou(chamadas, "biometric_audit_logs", "insert")).toHaveLength(0);
  });

  it("nao_admin_e_recusado_sem_chamar_a_vps", async () => {
    const { cliente } = fakeSupabase({ user_roles: { data: null } });
    const vps = { excluir: vi.fn() };
    await expect(deactivateBiometricsInternal(ctx(cliente), ALUNO, vps as never)).rejects.toThrow(/permiss/i);
    expect(vps.excluir).not.toHaveBeenCalled();
  });
});
