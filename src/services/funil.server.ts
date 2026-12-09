import { agruparFunil, custos, juntarGasto, totalizar, type EventoDoFunil, type LinhaDoFunil, type PeriodoEmDias, type TotaisDoFunil, type Custos } from "@/lib/funil";
import { decifrar } from "./trafego-pago.server";

/**
 * Funil de vendas do tráfego pago (só servidor, só administração). Lê o que o portal já sabe (visitas de anúncio, aulas experimentais,
 * matrículas iniciadas, 1ª mensalidade paga) e, se o Meta estiver conectado, o gasto por campanha. LEITURA PURA: não grava nada.
 * Falha do Meta nunca derruba o funil: o gasto some e a tela avisa.
 */

type Admin = any;

const LIMITE_LINHAS = 20_000;
const VERSAO_META = () => process.env["META_GRAPH_VERSION"] || "v23.0";

const hojeBRT = (agora: Date): string => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(agora);
const somarDias = (iso: string, d: number): string => {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};

export interface FunilDoPeriodo {
  periodo: { dias: PeriodoEmDias; de: string; ate: string };
  linhas: LinhaDoFunil[];
  totais: TotaisDoFunil;
  gasto: { situacao: "ok" | "sem_conexao" | "erro"; mensagem: string | null; total: number | null; semCorrespondencia: number; porMeta: Custos } | null;
  /** O que não pôde ser lido (migration pendente) e foi tratado como zero. */
  avisos: string[];
  /** Visitas que chegaram por clique de anúncio (fbclid), dentro das visitas contadas. */
  visitasDeAnuncio: number;
}

const tabelaAusente = (e: { code?: string } | null | undefined) => e?.code === "42P01" || e?.code === "PGRST205";

/** Gasto por campanha no período, pelo Insights do Meta. Nunca lança. */
async function gastoDoMeta(admin: Admin, de: string, ate: string, segredoMestre: string | undefined, f: typeof fetch): Promise<{ situacao: "ok" | "sem_conexao" | "erro"; mensagem: string | null; gastos: Array<{ campanha: string; gasto: number }> }> {
  try {
    const { data } = await admin.from("trafego_conexoes").select("publicos, segredos_cifrados").eq("plataforma", "meta").maybeSingle();
    const conta = ((data?.publicos ?? {}) as Record<string, string>)["conta_anuncios"];
    if (!data || !conta) return { situacao: "sem_conexao", mensagem: "Conecte o Meta Ads para ver o gasto e o custo por resultado.", gastos: [] };
    const token = decifrar(data.segredos_cifrados, segredoMestre)["token"];
    if (!token) return { situacao: "sem_conexao", mensagem: "Falta o token do Meta.", gastos: [] };
    const gastos: Array<{ campanha: string; gasto: number }> = [];
    let url: string | null =
      `https://graph.facebook.com/${VERSAO_META()}/${encodeURIComponent(conta)}/insights?level=campaign&fields=campaign_name,spend&limit=200&time_range=` +
      encodeURIComponent(JSON.stringify({ since: de, until: ate }));
    for (let pagina = 0; url && pagina < 10; pagina++) {
      const r: Response = await f(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
      const j = (await r.json().catch(() => ({}))) as { data?: Array<{ campaign_name?: string; spend?: string }>; paging?: { next?: string }; error?: { message?: string } };
      if (!r.ok) {
        const msg = String(j.error?.message ?? `erro ${r.status}`).split(token).join("[token]");
        return { situacao: "erro", mensagem: `O Meta recusou a leitura do gasto: ${msg}`, gastos: [] };
      }
      for (const linha of j.data ?? []) {
        const v = Number(linha.spend);
        if (linha.campaign_name && Number.isFinite(v)) gastos.push({ campanha: linha.campaign_name, gasto: v });
      }
      url = j.paging?.next ?? null;
    }
    return { situacao: "ok", mensagem: null, gastos };
  } catch {
    return { situacao: "erro", mensagem: "Não consegui falar com o Meta agora. O funil abaixo continua valendo.", gastos: [] };
  }
}

export async function carregarFunil(admin: Admin, dias: PeriodoEmDias, opcoes: { agora?: Date; fetchFn?: typeof fetch; segredoMestre?: string | undefined } = {}): Promise<FunilDoPeriodo> {
  const agora = opcoes.agora ?? new Date();
  const ate = hojeBRT(agora);
  const de = somarDias(ate, -(dias - 1));
  const inicioISO = `${de}T00:00:00-03:00`;
  const fimISO = `${somarDias(ate, 1)}T00:00:00-03:00`;
  const avisos: string[] = [];
  const eventos: EventoDoFunil[] = [];
  let visitasDeAnuncio = 0;

  // 1) Visitantes que chegaram por link com UTM ou anúncio.
  {
    const { data, error } = await admin
      .from("rastreio_visitas")
      .select("utm_campaign, utm_source, veio_de_anuncio")
      .gte("dia", de)
      .lte("dia", ate)
      .limit(LIMITE_LINHAS);
    if (error) {
      if (!tabelaAusente(error)) throw error;
      avisos.push("As visitas ainda não são contadas (falta aplicar a migration de visitas).");
    }
    for (const v of (data ?? []) as Array<Record<string, any>>) {
      eventos.push({ etapa: "visitantes", campanha: v["utm_campaign"], origem: v["utm_source"] });
      if (v["veio_de_anuncio"]) visitasDeAnuncio += 1;
    }
  }

  // 2) Leads (aula experimental) e matrículas iniciadas: as duas vêm da atribuição.
  const { data: atrib, error: eAtrib } = await admin
    .from("rastreio_atribuicoes")
    .select("enrollment_id, experimental_id, utm_campaign, utm_source")
    .gte("created_at", inicioISO)
    .lt("created_at", fimISO)
    .limit(LIMITE_LINHAS);
  if (eAtrib) {
    if (!tabelaAusente(eAtrib)) throw eAtrib;
    avisos.push("A origem das matrículas ainda não é guardada (falta aplicar a migration de atribuição).");
  }
  const matriculas = new Map<string, { campanha: string | null; origem: string | null }>();
  for (const a of (atrib ?? []) as Array<Record<string, any>>) {
    const base = { campanha: a["utm_campaign"] as string | null, origem: a["utm_source"] as string | null };
    if (a["experimental_id"]) eventos.push({ etapa: "leads", ...base });
    if (a["enrollment_id"]) {
      eventos.push({ etapa: "iniciadas", ...base });
      matriculas.set(String(a["enrollment_id"]), base);
    }
  }

  // 3) Pagantes: matrículas iniciadas no período cuja 1ª MENSALIDADE foi paga (taxa sozinha e produto não contam).
  if (matriculas.size > 0) {
    const { PREFIXO_TAXA_MATRICULA } = await import("@/lib/billing");
    const ids = [...matriculas.keys()];
    const primeira = new Map<string, { quando: string; valor: number }>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data: cobr } = await admin
        .from("charges")
        .select("enrollment_id, amount, paid_at, description, product_id")
        .in("enrollment_id", ids.slice(i, i + 200))
        .eq("status", "pago");
      for (const c of (cobr ?? []) as Array<Record<string, any>>) {
        if (c["product_id"] || String(c["description"] ?? "").startsWith(PREFIXO_TAXA_MATRICULA)) continue;
        const id = String(c["enrollment_id"]);
        const quando = String(c["paid_at"] ?? "");
        const atual = primeira.get(id);
        if (!atual || quando < atual.quando) primeira.set(id, { quando, valor: Number(c["amount"]) });
      }
    }
    for (const [id, p] of primeira) {
      const o = matriculas.get(id);
      if (o) eventos.push({ etapa: "pagantes", ...o, valor: p.valor });
    }
  }

  let linhas = agruparFunil(eventos);

  // 4) Gasto do Meta (opcional).
  const g = await gastoDoMeta(admin, de, ate, opcoes.segredoMestre ?? process.env["TRAFEGO_CRYPTO_KEY"], opcoes.fetchFn ?? fetch);
  let gasto: FunilDoPeriodo["gasto"] = null;
  if (g.situacao === "ok") {
    const j = juntarGasto(linhas, g.gastos);
    linhas = j.linhas;
    const totais = totalizar(linhas);
    gasto = { situacao: "ok", mensagem: null, total: j.total, semCorrespondencia: j.semCorrespondencia, porMeta: custos(j.total, totais) };
  } else {
    gasto = { situacao: g.situacao, mensagem: g.mensagem, total: null, semCorrespondencia: 0, porMeta: custos(null, { leads: 0, iniciadas: 0, pagantes: 0, receita: 0 }) };
  }

  return { periodo: { dias, de, ate }, linhas, totais: totalizar(linhas), gasto, avisos, visitasDeAnuncio };
}
