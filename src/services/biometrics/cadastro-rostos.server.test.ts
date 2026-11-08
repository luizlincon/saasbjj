import { describe, expect, it, vi } from "vitest";
import { cadastrarRostos } from "./cadastro-rostos.server";
import { ErroVps } from "./vps-client.server";

// "/9j/" é o início de um JPEG em base64; o conteúdo exato não importa para a orquestração.
const FOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]).toString("base64");
const ALUNO = "3f2a4b6c-1d2e-4f3a-8b4c-5d6e7f8a9b0c";

function deps(sobrescreve: Partial<Parameters<typeof cadastrarRostos>[0]> = {}) {
  let n = 0;
  return {
    studentId: ALUNO,
    photos: [FOTO, FOTO, FOTO],
    enviar: vi.fn(async () => ({ rostos: ++n })),
    limpar: vi.fn(async () => ({ removidos: 0 })),
    ...sobrescreve,
  };
}

describe("cadastrarRostos", () => {
  it("todas_as_fotos_ok_devolve_contagem_final_e_nao_limpa", async () => {
    const d = deps();
    await expect(cadastrarRostos(d)).resolves.toEqual({ rostos: 3 });
    expect(d.enviar).toHaveBeenCalledTimes(3);
    expect(d.limpar).not.toHaveBeenCalled();
  });

  it("decodifica_base64_para_bytes_jpeg", async () => {
    const d = deps();
    await cadastrarRostos(d);
    const bytes = vi.mocked(d.enviar).mock.calls[0]![0];
    expect(Array.from(bytes.slice(0, 2))).toEqual([0xff, 0xd8]);
  });

  it("uma_foto_so_basta_e_se_for_recusada_nao_apaga_o_cadastro_que_o_aluno_ja_tinha", async () => {
    const ok = deps({ photos: [FOTO] });
    await expect(cadastrarRostos(ok)).resolves.toEqual({ rostos: 1 });
    const recusada = deps({
      photos: [FOTO],
      enviar: vi.fn(async () => {
        throw new ErroVps("nenhum_rosto");
      }),
    });
    await expect(cadastrarRostos(recusada)).rejects.toMatchObject({ codigo: "nenhum_rosto", foto: 1 });
    expect(recusada.limpar).not.toHaveBeenCalled();
  });

  it("segunda_foto_falha_limpa_a_vps_e_informa_o_numero_da_foto", async () => {
    let n = 0;
    const d = deps({
      enviar: vi.fn(async () => {
        n += 1;
        if (n === 2) throw new ErroVps("nenhum_rosto");
        return { rostos: n };
      }),
    });
    await expect(cadastrarRostos(d)).rejects.toMatchObject({ codigo: "nenhum_rosto", foto: 2 });
    expect(d.limpar).toHaveBeenCalledTimes(1);
    expect(d.enviar).toHaveBeenCalledTimes(2); // não segue enviando depois da falha
  });

  it("vps_fora_do_ar_na_primeira_foto_tenta_limpar_e_propaga_indisponivel", async () => {
    const d = deps({
      enviar: vi.fn(async () => {
        throw new ErroVps("vps_indisponivel");
      }),
      limpar: vi.fn(async () => {
        throw new ErroVps("vps_indisponivel");
      }),
    });
    await expect(cadastrarRostos(d)).rejects.toMatchObject({ codigo: "vps_indisponivel", foto: 1 });
  });

  it.each([[0], [9]])("quantidade_de_fotos_invalida_%i_e_recusada_sem_chamar_a_vps", async (qtd) => {
    const d = deps({ photos: Array.from({ length: qtd }, () => FOTO) });
    await expect(cadastrarRostos(d)).rejects.toMatchObject({ codigo: "quantidade_de_fotos_invalida" });
    expect(d.enviar).not.toHaveBeenCalled();
  });

  it("base64_invalido_e_recusado_antes_de_chamar_a_vps", async () => {
    const d = deps({ photos: [FOTO, "###nao-e-base64###", FOTO] });
    await expect(cadastrarRostos(d)).rejects.toMatchObject({ codigo: "imagem_invalida", foto: 2 });
    expect(d.enviar).not.toHaveBeenCalled();
  });

  it("aceita_prefixo_data_url_e_tira", async () => {
    const d = deps({ photos: [`data:image/jpeg;base64,${FOTO}`, FOTO, FOTO] });
    await expect(cadastrarRostos(d)).resolves.toEqual({ rostos: 3 });
  });
});
