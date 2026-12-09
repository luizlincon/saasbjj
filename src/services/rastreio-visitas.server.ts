import { limparRastreio } from "@/lib/meta-eventos";

type Admin = any;

/**
 * Conta a visita de quem CHEGOU por link com UTM ou clique de anúncio: uma por visitante por dia (índice único). Só servidor.
 * Nunca lança (contagem de visita não pode atrapalhar página nenhuma) e ignora visita sem nenhum sinal de origem.
 */
export async function registrarVisitaSemFalhar(admin: Admin, args: { visitante: string; rastreio: unknown }): Promise<void> {
  try {
    if (!/^[A-Za-z0-9-]{8,64}$/.test(args.visitante)) return;
    const r = limparRastreio(args.rastreio);
    const temUtm = !!(r.utm_source || r.utm_campaign || r.utm_medium || r.utm_content || r.utm_term);
    if (!temUtm && !r.fbc) return;
    const { error } = await admin.from("rastreio_visitas").insert(
      {
        visitante: args.visitante,
        dia: new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()),
        utm_source: r.utm_source ?? null,
        utm_medium: r.utm_medium ?? null,
        utm_campaign: r.utm_campaign ?? null,
        utm_content: r.utm_content ?? null,
        utm_term: r.utm_term ?? null,
        veio_de_anuncio: !!r.fbc,
        pagina: r.url ?? null,
      },
    );
    if (error && error.code !== "23505" && error.code !== "42P01" && error.code !== "PGRST205") console.error("[rastreio] visita não gravada:", error.message);
  } catch (e) {
    console.error("[rastreio] visita falhou:", (e as Error).message);
  }
}
