import { describe, expect, it } from "vitest";
import { enquadrar, fotoValida, limitarDeslocamento, LIMITE_DATA_URL } from "./foto-perfil";

describe("enquadrar", () => {
  it("foto_quadrada_sem_zoom_ocupa_a_janela_toda", () => {
    expect(enquadrar({ w: 500, h: 500 }, 280, 1, 0, 0)).toEqual({ escala: 0.56, x: 0, y: 0 });
  });

  it("foto_larga_cobre_pela_altura_e_pode_correr_na_horizontal", () => {
    const e = enquadrar({ w: 1000, h: 500 }, 280, 1, 0, 0);
    expect(e.escala).toBeCloseTo(0.56);
    expect(e.x).toBeCloseTo(-140); // sobra 280 px de largura, centralizada
    const direita = enquadrar({ w: 1000, h: 500 }, 280, 1, 9999, 0);
    expect(direita.x).toBeCloseTo(0); // encosta na borda, sem espaço vazio
    const esquerda = enquadrar({ w: 1000, h: 500 }, 280, 1, -9999, 0);
    expect(esquerda.x).toBeCloseTo(-280);
  });

  it("zoom_aproxima_e_nunca_passa_do_maximo_nem_abaixo_de_1", () => {
    expect(enquadrar({ w: 500, h: 500 }, 280, 2, 0, 0).escala).toBeCloseTo(1.12);
    expect(enquadrar({ w: 500, h: 500 }, 280, 99, 0, 0).escala).toBeCloseTo(2.24);
    expect(enquadrar({ w: 500, h: 500 }, 280, 0.2, 0, 0).escala).toBeCloseTo(0.56);
  });

  it("com_zoom_o_arraste_e_limitado_para_nao_mostrar_borda", () => {
    const e = enquadrar({ w: 500, h: 500 }, 280, 2, 9999, 9999);
    expect(e.x).toBeCloseTo(0);
    expect(e.y).toBeCloseTo(0);
  });
});

describe("limitarDeslocamento", () => {
  it("sem_folga_o_deslocamento_vira_zero", () => {
    expect(limitarDeslocamento({ w: 500, h: 500 }, 280, 1, 50, -50)).toEqual({ dx: 0, dy: 0 });
  });
  it("mantem_o_que_cabe", () => {
    const r = limitarDeslocamento({ w: 500, h: 500 }, 280, 2, 30, -20);
    expect(r.dx).toBeCloseTo(30);
    expect(r.dy).toBeCloseTo(-20);
  });
});

describe("fotoValida", () => {
  it("aceita_jpeg_pequeno", () => expect(fotoValida("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toBe(true));
  it("recusa_outros_tipos_e_lixo", () => {
    expect(fotoValida("data:image/png;base64,AAAA")).toBe(false);
    expect(fotoValida("http://x/foto.jpg")).toBe(false);
    expect(fotoValida("data:image/jpeg;base64,<script>")).toBe(false);
    expect(fotoValida(null)).toBe(false);
  });
  it("recusa_muito_grande", () =>
    expect(fotoValida("data:image/jpeg;base64," + "A".repeat(LIMITE_DATA_URL))).toBe(false));
});
