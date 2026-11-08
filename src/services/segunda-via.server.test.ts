import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { buscarAlunosPorCelular, gerarSegundaVia } from "./segunda-via.server";

const ALUNO = { id: "11111111-1111-1111-1111-111111111111", full_name: "Heitor Souza Lima", photo_url: "data:foto", phone: null };

function banco(extra: Record<string, unknown> = {}) {
  return fakeSupabase({
    guardians: { data: [{ id: "g1", phone: "(11) 98765-4321" }, { id: "g2", phone: "(11) 91111-2222" }] },
    guardian_students: { data: [{ student_id: ALUNO.id }] },
    students: { data: [ALUNO] },
    charges: { data: [{ student_id: ALUNO.id }, { student_id: ALUNO.id }] },
    ...extra,
  });
}

describe("buscarAlunosPorCelular", () => {
  it("devolve_so_nome_abreviado_foto_e_quantidade_em_aberto", async () => {
    const { cliente } = banco();
    const r = await buscarAlunosPorCelular({ supabase: cliente, telefone: "11987654321" });
    expect(r).toEqual([{ id: ALUNO.id, nome: "Heitor L.", foto: "data:foto" }]);
    expect(JSON.stringify(r)).not.toMatch(/cpf|email|phone/i);
  });

  it("celular_invalido_nao_consulta_nada", async () => {
    const { cliente, chamadas } = banco();
    expect(await buscarAlunosPorCelular({ supabase: cliente, telefone: "123" })).toEqual([]);
    expect(chamadas).toHaveLength(0);
  });

  it("responsavel_de_outro_numero_nao_traz_alunos", async () => {
    const { cliente } = banco({ guardians: { data: [{ id: "g2", phone: "(11) 91111-2222" }] }, students: { data: [] } });
    expect(await buscarAlunosPorCelular({ supabase: cliente, telefone: "11987654321" })).toEqual([]);
  });
});

describe("gerarSegundaVia", () => {
  const asaas = { getPixQrCode: vi.fn().mockResolvedValue({ payload: "000201PIX", encodedImage: "QR" }) };

  it("recusa_aluno_que_nao_pertence_ao_celular", async () => {
    const { cliente } = banco();
    await expect(
      gerarSegundaVia({
        supabase: cliente,
        asaas,
        telefone: "11987654321",
        studentId: "22222222-2222-2222-2222-222222222222",
        hoje: "2026-11-08",
      }),
    ).rejects.toThrow(/Não encontramos/);
  });

  it("busca_o_pix_no_asaas_quando_a_cobranca_nao_tem_e_marca_atraso", async () => {
    const { cliente } = banco({
      charges: {
        data: [
          { id: "c1", amount: 130, due_date: "2026-10-05", description: "Mensalidade 10/2026", asaas_payment_id: "pay_1", pix_copy_paste: null, pix_qr_code: null, invoice_url: null },
        ],
      },
    });
    const r = await gerarSegundaVia({ supabase: cliente, asaas, telefone: "11987654321", studentId: ALUNO.id, hoje: "2026-11-08" });
    expect(asaas.getPixQrCode).toHaveBeenCalledWith("pay_1");
    expect(r[0]).toMatchObject({ valor: 130, atrasada: true, pixCopiaECola: "000201PIX", qrCode: "QR" });
  });
});
