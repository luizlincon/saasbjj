import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizarModelos, normalizarTamanhos } from "@/lib/compra-coletiva";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// Cada "entrar na lista" cria um PIX no Asaas (e descarta o anterior): limite por usuário para ninguém abrir cobranças em série.
const pedidosPorUsuario = new LimitadorDeTentativas(10, 10 * 60_000);

/** Só o super admin (`admin_master`) cria, ativa, fecha e cancela listas. Checado aqui, com o cliente de serviço, em toda gravação. */
async function exigirSuperAdmin(userId: string | undefined) {
  if (!userId) throw new Error("Sem permissão");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any).from("user_roles").select("role").eq("user_id", userId).eq("role", "admin_master").limit(1).maybeSingle();
  if (!data) throw new Error("Só o super admin pode gerenciar as listas de compra coletiva.");
  return supabaseAdmin as any;
}

const hojeBRT = async () => (await import("@/lib/brt")).brtParts(new Date()).todayISO;

/** Mensagem segura para a tela: erros de regra (ListaInvalida) passam; o resto vira texto genérico (e fica no log). */
async function protegido<T>(fn: () => Promise<T>): Promise<T> {
  const { ListaInvalida } = await import("./compra-coletiva.server");
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ListaInvalida) throw new Error(e.message);
    console.error("[compra-coletiva]", e);
    throw new Error("Não foi possível concluir agora. Tente de novo.");
  }
}

// ------------------------------------------------------------------------------------------------ aluno (qualquer usuário logado)

export const listasDoAlunoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { listasDoAluno } = await import("./compra-coletiva.server");
    return protegido(async () => listasDoAluno({ admin: supabaseAdmin as any, userId: (context as { userId: string }).userId, hoje: await hojeBRT() }));
  });

export const entrarNaListaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  // Aceita o carrinho (`itens`) e o formato antigo (um tamanho/modelo): página aberta antes do deploy continua funcionando.
  .inputValidator((d: unknown) =>
    z
      .object({
        listaId: z.string().uuid(),
        studentId: z.string().uuid(),
        itens: z.array(z.object({ modelo: z.string().max(40).nullable().optional(), tamanho: z.string().max(12).nullable(), quantidade: z.number().int().min(1).max(30) })).min(1).max(20).optional(),
        tamanho: z.string().max(12).nullable().optional(),
        modelo: z.string().max(40).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (!pedidosPorUsuario.tentar((context as { userId: string }).userId)) throw new Error("Muitas tentativas. Aguarde alguns minutos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { criarPedidoDaLista } = await import("./compra-coletiva.server");
    return protegido(async () =>
      criarPedidoDaLista(
        { admin: supabaseAdmin as any, asaas: AsaasClient as any, userId: (context as { userId: string }).userId, hoje: await hojeBRT() },
        { listaId: data.listaId, studentId: data.studentId, itens: data.itens ?? [{ modelo: data.modelo ?? null, tamanho: data.tamanho ?? null, quantidade: 1 }] },
      ),
    );
  });

// ------------------------------------------------------------------------------------------------ super admin

export const listasAdminFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await exigirSuperAdmin((context as { userId?: string }).userId);
    const { listarListasAdmin } = await import("./compra-coletiva.server");
    return protegido(async () => listarListasAdmin(admin, await hojeBRT()));
  });

export const resumoDaListaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = await exigirSuperAdmin((context as { userId?: string }).userId);
    const { resumoDaListaAdmin } = await import("./compra-coletiva.server");
    return protegido(() => resumoDaListaAdmin(admin, data.id));
  });

const DADOS = z.object({
  id: z.string().uuid().nullable(),
  titulo: z.string().trim().min(3).max(120),
  descricao: z.string().max(1000).nullable(),
  preco: z.number().min(5).max(100000),
  tamanhos: z.array(z.string().max(12)).max(20),
  modelos: z.array(z.object({ nome: z.string().max(40), preco: z.number().min(5).max(100000) })).max(6).default([]),
  imagemUrl: z.string().max(500).regex(/^(https:\/\/|\/)/, "A imagem precisa ser um endereço https:// ou um caminho do site.").nullable(),
  minimo: z.number().int().min(1).max(1000),
  dataLimite: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const salvarListaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => DADOS.parse(d))
  .handler(async ({ data, context }) => {
    const ator = (context as { userId?: string }).userId;
    const admin = await exigirSuperAdmin(ator);
    const { salvarLista } = await import("./compra-coletiva.server");
    const hoje = await hojeBRT();
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    return protegido(async () => {
      // Data no passado só vale para lista já existente (prorrogar é o caso comum); lista nova precisa de um prazo futuro.
      if (!data.id && data.dataLimite < hoje) throw new (await import("./compra-coletiva.server")).ListaInvalida("A data limite não pode ser no passado.");
      const id = await salvarLista(admin, ator!, data.id, {
        titulo: data.titulo,
        descricao: data.descricao,
        preco: data.preco,
        tamanhos: normalizarTamanhos(data.tamanhos),
        modelos: normalizarModelos(data.modelos),
        imagemUrl: data.imagemUrl,
        minimo: data.minimo,
        dataLimite: data.dataLimite,
      }, AsaasClient as any);
      return { id };
    });
  });

export const definirAtivaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), ativa: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = await exigirSuperAdmin((context as { userId?: string }).userId);
    const { definirAtiva } = await import("./compra-coletiva.server");
    return protegido(async () => {
      await definirAtiva(admin, data.id, data.ativa);
      return { ok: true as const };
    });
  });

export const fecharListaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = await exigirSuperAdmin((context as { userId?: string }).userId);
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { fecharLista } = await import("./compra-coletiva.server");
    return protegido(async () => fecharLista(admin, AsaasClient as any, data.id, await hojeBRT()));
  });

export const cancelarListaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = await exigirSuperAdmin((context as { userId?: string }).userId);
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { cancelarLista } = await import("./compra-coletiva.server");
    return protegido(() => cancelarLista(admin, AsaasClient as any, data.id));
  });
