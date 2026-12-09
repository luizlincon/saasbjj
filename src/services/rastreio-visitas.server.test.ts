import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import { registrarVisitaSemFalhar } from "./rastreio-visitas.server";

const mem = (bd: Tabelas) => memSupabase(bd, { unico: { rastreio_visitas: [["visitante", "dia"]] }, aoInserir: (t, l) => { if (t === "rastreio_visitas") l["dia"] ??= "2026-12-10"; } }).cliente as never;
const V = "visitante-12345";

describe("registrarVisitaSemFalhar", () => {
  it("grava a visita de quem chegou com UTM ou clique de anúncio, uma por dia", async () => {
    const bd: Tabelas = { rastreio_visitas: [] };
    await registrarVisitaSemFalhar(mem(bd), { visitante: V, rastreio: { utm_source: "facebook", utm_campaign: "jan", fbc: "fb.1.1700000000000.IwAR0abcdefgh" } });
    await registrarVisitaSemFalhar(mem(bd), { visitante: V, rastreio: { utm_source: "facebook" } });
    expect(bd["rastreio_visitas"]).toHaveLength(1);
    expect(bd["rastreio_visitas"]![0]).toMatchObject({ utm_campaign: "jan", veio_de_anuncio: true });
  });

  it("sem sinal de origem, id ruim ou lixo: não grava nada e não lança", async () => {
    const bd: Tabelas = { rastreio_visitas: [] };
    await registrarVisitaSemFalhar(mem(bd), { visitante: V, rastreio: {} });
    await registrarVisitaSemFalhar(mem(bd), { visitante: "<x>", rastreio: { utm_source: "a" } });
    await registrarVisitaSemFalhar(mem(bd), { visitante: V, rastreio: "texto" });
    expect(bd["rastreio_visitas"]).toHaveLength(0);
  });

  it("erro de banco nunca lança", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(registrarVisitaSemFalhar({ from: () => { throw new Error("boom"); } } as never, { visitante: V, rastreio: { utm_source: "a" } })).resolves.toBeUndefined();
    log.mockRestore();
  });
});
