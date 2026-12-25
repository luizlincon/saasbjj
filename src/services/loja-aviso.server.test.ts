import { describe, expect, it, vi } from "vitest";
import { avisoDoDonoDoAmbiente } from "./loja-aviso.server";

const AMBIENTE = { WHATSAPP_PROVIDER: "evolution", EVOLUTION_API_URL: "https://evo.test", EVOLUTION_API_KEY: "k", EVOLUTION_API_INSTANCE: "inst", LOJA_AVISO_WHATSAPP: "61 99999-1111" };
const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });
const semEspera = async () => {};

function fetchQue(respostas: Response[]) {
  const chamadas: Array<{ url: string; corpo: Record<string, unknown>; idem: string | undefined }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    chamadas.push({ url: String(url), corpo: JSON.parse(String(init.body)), idem: (init.headers as Record<string, string>)["Idempotency-Key"] });
    return (respostas.shift() ?? json(500, {})).clone();
  }) as unknown as typeof fetch;
  return { fetchFn, chamadas };
}

describe("avisoDoDonoDoAmbiente", () => {
  it("manda o texto para o número do dono pela Evolution, com a chave do pedido", async () => {
    const { fetchFn, chamadas } = fetchQue([json(201, { key: { id: "MSG1" } })]);
    const avisar = avisoDoDonoDoAmbiente(AMBIENTE, fetchFn, semEspera)!;
    await avisar("Luis comprou", "loja-pago-ped-1");
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]!.url).toBe("https://evo.test/message/sendText/inst");
    expect(chamadas[0]!.corpo).toEqual({ number: "5561999991111", text: "Luis comprou" });
    expect(chamadas[0]!.idem).toBe("loja-pago-ped-1");
  });

  it("falha passageira (500) tenta de novo e acaba entregando", async () => {
    const { fetchFn, chamadas } = fetchQue([json(500, {}), json(500, {}), json(201, { key: { id: "MSG1" } })]);
    await avisoDoDonoDoAmbiente(AMBIENTE, fetchFn, semEspera)!("x", "k");
    expect(chamadas).toHaveLength(3);
  });

  it("falha que não adianta repetir (400) para na primeira; esgotadas as tentativas, lança com o motivo", async () => {
    const a = fetchQue([json(400, { response: { message: [{ exists: false }] } })]);
    await expect(avisoDoDonoDoAmbiente(AMBIENTE, a.fetchFn, semEspera)!("x", "k")).rejects.toThrow("número sem WhatsApp");
    expect(a.chamadas).toHaveLength(1);
    const b = fetchQue([json(500, {}), json(500, {}), json(500, {})]);
    await expect(avisoDoDonoDoAmbiente(AMBIENTE, b.fetchFn, semEspera)!("x", "k")).rejects.toThrow("HTTP 500");
    expect(b.chamadas).toHaveLength(3);
  });

  it("desligado, ou sem WhatsApp configurado, não há aviso", () => {
    expect(avisoDoDonoDoAmbiente({ ...AMBIENTE, LOJA_AVISO_WHATSAPP: "desligado" })).toBeNull();
    expect(avisoDoDonoDoAmbiente({})).toBeNull();
  });

  it("usa o número do ambiente quando configurado", async () => {
    const { fetchFn, chamadas } = fetchQue([json(201, { key: { id: "M" } })]);
    await avisoDoDonoDoAmbiente({ ...AMBIENTE, LOJA_AVISO_WHATSAPP: "61 98888-7777" }, fetchFn, vi.fn(semEspera))!("x", "k");
    expect(chamadas[0]!.corpo["number"]).toBe("5561988887777");
  });
});
