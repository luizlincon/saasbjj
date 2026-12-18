/**
 * Funil de vendas do tráfego pago. Regras puras (sem banco, sem rede): agrupa o que o servidor leu por campanha, calcula taxas e custo.
 * Etapas: visitantes (chegaram por link com UTM/anúncio) → leads (aula experimental) → matrículas iniciadas → pagantes (1ª mensalidade paga).
 */

export const SEM_ORIGEM = "(sem origem)";

export type EtapaDoFunil = "visitantes" | "leads" | "iniciadas" | "pagantes";

export interface EventoDoFunil {
  etapa: EtapaDoFunil;
  campanha: string | null | undefined;
  origem?: string | null | undefined;
  /** Receita (só nos pagantes). */
  valor?: number | undefined;
}

export interface LinhaDoFunil {
  campanha: string;
  visitantes: number;
  leads: number;
  iniciadas: number;
  pagantes: number;
  receita: number;
  /** Gasto do anúncio, quando o Meta devolveu uma campanha de mesmo nome. */
  gasto: number | null;
}

export const chaveDaCampanha = (c: string | null | undefined): string => (c ?? "").trim().toLowerCase();

const nomeExibido = (campanha: string | null | undefined, origem: string | null | undefined): string => {
  const c = (campanha ?? "").trim();
  if (c) return c;
  const o = (origem ?? "").trim();
  return o ? `(${o}, sem campanha)` : SEM_ORIGEM;
};

/** Agrupa por campanha (nome sem diferenciar maiúsculas). Ordena por pagantes, depois leads, depois visitantes. */
export function agruparFunil(eventos: readonly EventoDoFunil[]): LinhaDoFunil[] {
  const mapa = new Map<string, LinhaDoFunil>();
  for (const e of eventos) {
    const nome = nomeExibido(e.campanha, e.origem);
    const chave = chaveDaCampanha(nome);
    let l = mapa.get(chave);
    if (!l) {
      l = { campanha: nome, visitantes: 0, leads: 0, iniciadas: 0, pagantes: 0, receita: 0, gasto: null };
      mapa.set(chave, l);
    }
    l[e.etapa] += 1;
    if (e.etapa === "pagantes" && e.valor !== undefined && Number.isFinite(e.valor)) l.receita += e.valor;
  }
  return [...mapa.values()]
    .map((l) => ({ ...l, receita: Math.round(l.receita * 100) / 100 }))
    .sort((a, b) => b.pagantes - a.pagantes || b.leads - a.leads || b.visitantes - a.visitantes || a.campanha.localeCompare(b.campanha));
}

/**
 * Junta o gasto do Meta (por nome de campanha) às linhas. Gasto de campanha que não aparece no funil NÃO se perde: vai em `semCorrespondencia`
 * (campanha sem visita ainda, ou nome do anúncio diferente do `utm_campaign`).
 */
export function juntarGasto(linhas: readonly LinhaDoFunil[], gastos: ReadonlyArray<{ campanha: string; gasto: number }>): { linhas: LinhaDoFunil[]; semCorrespondencia: number; total: number } {
  const porNome = new Map<string, number>();
  for (const g of gastos) porNome.set(chaveDaCampanha(g.campanha), (porNome.get(chaveDaCampanha(g.campanha)) ?? 0) + g.gasto);
  const usados = new Set<string>();
  const saida = linhas.map((l) => {
    const k = chaveDaCampanha(l.campanha);
    if (!porNome.has(k)) return { ...l };
    usados.add(k);
    return { ...l, gasto: Math.round(porNome.get(k)! * 100) / 100 };
  });
  let semCorrespondencia = 0;
  for (const [k, v] of porNome) if (!usados.has(k)) semCorrespondencia += v;
  const total = [...porNome.values()].reduce((s, v) => s + v, 0);
  return { linhas: saida, semCorrespondencia: Math.round(semCorrespondencia * 100) / 100, total: Math.round(total * 100) / 100 };
}

export interface TotaisDoFunil {
  visitantes: number;
  leads: number;
  iniciadas: number;
  pagantes: number;
  receita: number;
}

export function totalizar(linhas: readonly LinhaDoFunil[]): TotaisDoFunil {
  const t: TotaisDoFunil = { visitantes: 0, leads: 0, iniciadas: 0, pagantes: 0, receita: 0 };
  for (const l of linhas) {
    t.visitantes += l.visitantes;
    t.leads += l.leads;
    t.iniciadas += l.iniciadas;
    t.pagantes += l.pagantes;
    t.receita += l.receita;
  }
  t.receita = Math.round(t.receita * 100) / 100;
  return t;
}

/** Divisão segura: sem base, sem número (a tela mostra "—", nunca "NaN" nem "Infinity"). */
export function razao(parte: number, base: number): number | null {
  return base > 0 && Number.isFinite(parte) ? parte / base : null;
}

export interface Custos {
  /** Custo por lead (aula experimental agendada). */
  cpl: number | null;
  /** Custo por matrícula iniciada. */
  custoPorIniciada: number | null;
  /** Custo de aquisição: gasto por aluno que pagou a 1ª mensalidade. */
  cac: number | null;
  /** Retorno sobre o gasto: receita da 1ª mensalidade / gasto. */
  roas: number | null;
}

export function custos(gasto: number | null | undefined, t: Pick<TotaisDoFunil, "leads" | "iniciadas" | "pagantes" | "receita">): Custos {
  if (gasto === null || gasto === undefined || !Number.isFinite(gasto) || gasto <= 0) return { cpl: null, custoPorIniciada: null, cac: null, roas: null };
  return { cpl: razao(gasto, t.leads), custoPorIniciada: razao(gasto, t.iniciadas), cac: razao(gasto, t.pagantes), roas: razao(t.receita, gasto) };
}

/** Taxa entre duas etapas seguidas (0–1) ou nulo. */
export const taxa = razao;

export const PERIODOS = [7, 30, 90] as const;
export type PeriodoEmDias = (typeof PERIODOS)[number];

/** Modelo de link para os anúncios: o Meta troca os {{ }} pelo nome da campanha e do anúncio. */
export const PARAMETROS_DO_ANUNCIO = "utm_source=facebook&utm_medium=cpc&utm_campaign={{campaign.name}}&utm_content={{ad.name}}";

export function linkParaAnuncio(site: string, caminho: "/aula-experimental" | "/matricula" | "/", academiaSlug?: string | null): string {
  // `a=<slug>` diz a QUAL academia a página pública pertence (SaaS multi-academia).
  const academia = academiaSlug ? `&a=${encodeURIComponent(academiaSlug)}` : "";
  return `${site.replace(/\/+$/, "")}${caminho}?${PARAMETROS_DO_ANUNCIO}${academia}`;
}
