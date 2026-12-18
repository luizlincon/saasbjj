// Server-only. Descobre a academia de CADA requisição (usada pelo middleware global em `src/start.ts`).
// Ordem: 1) usuário logado -> a academia dele (o navegador NUNCA escolhe); 2) visitante com o slug da página pública
// (cabeçalho `x-academia`, `?a=` da URL ou cookie `academia`) -> essa academia; 3) só existe UMA academia -> ela. Nada disso -> sem contexto (as consultas
// escopadas falham, e webhooks/timer definem a academia a partir do registro que tratam).
import { supabaseAdminBruto } from "@/integrations/supabase/client.server";
import { getOptionalUserId } from "@/lib/auth-context.server";
import { slugDaRequisicao } from "@/lib/academia-slug";

export interface DepsDaRequisicao {
  userId: () => Promise<string | null>;
  academiaDoUsuario: (userId: string) => Promise<string | null>;
  academiaPorSlug: (slug: string) => Promise<string | null>;
  academiaUnica: () => Promise<string | null>;
  agora: () => number;
}

const TTL_USUARIO_MS = 60_000;
const TTL_UNICA_MS = 30_000;

const cacheUsuario = new Map<string, { id: string | null; ate: number }>();
let cacheUnica: { id: string | null; ate: number } | null = null;

export function limparCachesDeAcademia(): void {
  cacheUsuario.clear();
  cacheUnica = null;
}

const depsReais: DepsDaRequisicao = {
  userId: () => getOptionalUserId(),
  academiaDoUsuario: async (userId) => {
    const { data: vinculo } = await supabaseAdminBruto
      .from("academia_membros")
      .select("academia_id")
      .eq("user_id", userId)
      .order("criado_em", { ascending: true })
      .order("academia_id", { ascending: true })
      .limit(1)
      .maybeSingle();
    return ((vinculo as { academia_id?: string } | null)?.academia_id) ?? null;
  },
  academiaPorSlug: async (slug) => {
    const { data } = await supabaseAdminBruto.from("academias").select("id, status").eq("slug", slug).maybeSingle();
    const linha = data as { id: string; status: string } | null;
    return linha && linha.status !== "cancelada" ? linha.id : null;
  },
  academiaUnica: async () => {
    const { data } = await supabaseAdminBruto.from("academias").select("id").limit(2);
    const linhas = (data as { id: string }[] | null) ?? [];
    return linhas.length === 1 ? linhas[0]!.id : null;
  },
  agora: () => Date.now(),
};

export async function resolverAcademiaDaRequisicao(request: Request, deps: DepsDaRequisicao = depsReais): Promise<string | null> {
  const agora = deps.agora();
  try {
    const userId = await deps.userId();
    if (userId) {
      const guardado = cacheUsuario.get(userId);
      if (guardado && guardado.ate > agora) return guardado.id;
      const id = await deps.academiaDoUsuario(userId);
      // Só guarda quando achou: "ainda sem academia" (cadastro em andamento) não pode ficar preso 60 s.
      if (id) cacheUsuario.set(userId, { id, ate: agora + TTL_USUARIO_MS });
      return id; // logado sem academia: NUNCA cai em outra
    }

    const slug = slugDaRequisicao(request.url, request.headers.get("x-academia"), request.headers.get("cookie"));
    if (slug) {
      const id = await deps.academiaPorSlug(slug);
      if (id) return id;
      return null; // slug informado e inexistente: não adivinha outra academia
    }

    if (cacheUnica && cacheUnica.ate > agora) return cacheUnica.id;
    const unica = await deps.academiaUnica();
    cacheUnica = { id: unica, ate: agora + TTL_UNICA_MS };
    return unica;
  } catch (e) {
    console.error("[academia] falha ao resolver a academia da requisição:", e);
    return null;
  }
}
