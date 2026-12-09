import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import { cifrar } from "./trafego-pago.server";
import { carregarFunil } from "./funil.server";

const MESTRE = "x".repeat(40);
const AGORA = new Date("2026-12-10T15:00:00Z"); // 12:00 em Brasília
const mem = (bd: Tabelas) => memSupabase(bd).cliente as never;
const TAXA = "Taxa de matrícula";

const base = (): Tabelas => ({
  trafego_conexoes: [],
  rastreio_visitas: [
    { dia: "2026-12-05", utm_campaign: "Janeiro", utm_source: "facebook", veio_de_anuncio: true },
    { dia: "2026-12-06", utm_campaign: "janeiro", utm_source: "facebook", veio_de_anuncio: false },
    { dia: "2026-10-01", utm_campaign: "Antiga", utm_source: "facebook", veio_de_anuncio: true }, // fora do período
  ],
  rastreio_atribuicoes: [
    { enrollment_id: null, experimental_id: "x1", utm_campaign: "Janeiro", utm_source: "facebook", created_at: "2026-12-06T13:00:00Z" },
    { enrollment_id: "e1", experimental_id: null, utm_campaign: "Janeiro", utm_source: "facebook", created_at: "2026-12-07T13:00:00Z" },
    { enrollment_id: "e2", experimental_id: null, utm_campaign: null, utm_source: null, created_at: "2026-12-08T13:00:00Z" },
    { enrollment_id: "e0", experimental_id: null, utm_campaign: "Antiga", utm_source: "facebook", created_at: "2026-10-01T13:00:00Z" },
  ],
  charges: [
    { enrollment_id: "e1", amount: 80, paid_at: "2026-12-07T14:00:00Z", description: `${TAXA} — Progressive`, product_id: null, status: "pago" },
    { enrollment_id: "e1", amount: 149.9, paid_at: "2026-12-07T14:05:00Z", description: "Mensalidade 12/2026", product_id: null, status: "pago" },
    { enrollment_id: "e2", amount: 129.9, paid_at: "2026-12-09T10:00:00Z", description: "Mensalidade", product_id: null, status: "pendente" },
  ],
});

describe("carregarFunil", () => {
  it("conta visitas, aulas experimentais, matrículas e pagantes só do período; taxa de matrícula não conta como pagamento", async () => {
    const f = await carregarFunil(mem(base()), 30, { agora: AGORA, segredoMestre: MESTRE });
    expect(f.periodo).toEqual({ dias: 30, de: "2026-11-11", ate: "2026-12-10" });
    const jan = f.linhas.find((l) => l.campanha.toLowerCase() === "janeiro")!;
    expect(jan).toMatchObject({ visitantes: 2, leads: 1, iniciadas: 1, pagantes: 1, receita: 149.9 });
    expect(f.linhas.find((l) => l.campanha === "(sem origem)")).toMatchObject({ iniciadas: 1, pagantes: 0 }); // e2 ainda não pagou
    expect(f.linhas.find((l) => l.campanha === "Antiga")).toBeUndefined();
    expect(f.totais).toMatchObject({ visitantes: 2, leads: 1, iniciadas: 2, pagantes: 1, receita: 149.9 });
    expect(f.visitasDeAnuncio).toBe(1);
    expect(f.gasto).toMatchObject({ situacao: "sem_conexao", total: null });
  });

  it("com o Meta conectado junta o gasto por campanha e calcula o CAC", async () => {
    const bd = base();
    bd["trafego_conexoes"] = [{ plataforma: "meta", publicos: { conta_anuncios: "act_123456" }, segredos_cifrados: cifrar({ token: "EAAB" + "t".repeat(40) }, MESTRE) }];
    const f = vi.fn(async () => new Response(JSON.stringify({ data: [{ campaign_name: "janeiro", spend: "200.00" }, { campaign_name: "Outra", spend: "50.50" }] }), { status: 200 }));
    const r = await carregarFunil(mem(bd), 30, { agora: AGORA, segredoMestre: MESTRE, fetchFn: f as never });
    const url = decodeURIComponent((f.mock.calls[0] as unknown as [string])[0]);
    expect(url).toContain("act_123456/insights");
    expect(url).toContain('"since":"2026-11-11"');
    expect(r.gasto).toMatchObject({ situacao: "ok", total: 250.5, semCorrespondencia: 50.5 });
    expect(r.gasto!.porMeta.cac).toBeCloseTo(250.5, 2);
    expect(r.linhas.find((l) => l.campanha.toLowerCase() === "janeiro")!.gasto).toBe(200);
  });

  it("o Meta recusando ou caindo NÃO derruba o funil (e o token não vaza na mensagem)", async () => {
    const token = "EAAB" + "t".repeat(40);
    const bd = base();
    bd["trafego_conexoes"] = [{ plataforma: "meta", publicos: { conta_anuncios: "act_123456" }, segredos_cifrados: cifrar({ token }, MESTRE) }];
    const recusa = vi.fn(async () => new Response(JSON.stringify({ error: { message: `token ${token} expirou` } }), { status: 400 }));
    const a = await carregarFunil(mem(bd), 7, { agora: AGORA, segredoMestre: MESTRE, fetchFn: recusa as never });
    expect(a.gasto?.situacao).toBe("erro");
    expect(a.gasto?.mensagem).not.toContain(token);
    expect(a.totais.iniciadas).toBeGreaterThan(0);
    const cai = await carregarFunil(mem(bd), 7, { agora: AGORA, segredoMestre: MESTRE, fetchFn: (async () => { throw new Error("rede"); }) as never });
    expect(cai.gasto?.situacao).toBe("erro");
  });

  it("migration pendente (tabela ausente) vira aviso, não erro", async () => {
    const quebrado = {
      from: (t: string) => {
        const c: any = { select: () => c, gte: () => c, lte: () => c, lt: () => c, limit: () => c, eq: () => c, in: () => c, maybeSingle: () => c };
        c.then = (res: (v: unknown) => void) => res(t.startsWith("rastreio_") ? { data: null, error: { code: "42P01" } } : { data: null, error: null });
        return c;
      },
    } as never;
    const f = await carregarFunil(quebrado, 30, { agora: AGORA, segredoMestre: MESTRE });
    expect(f.avisos).toHaveLength(2);
    expect(f.totais.visitantes).toBe(0);
  });
});
