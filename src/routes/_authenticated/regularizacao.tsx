import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { idsDosMeusAlunos } from "@/lib/meus-alunos";
import { CHARGE_STATUS } from "@/lib/checkmat";
import { dateBR, hojeISO, money } from "@/lib/format";
import { situacaoDaCobranca } from "@/lib/parcelas";
import { agruparPorAluno, ROTULO_TIPO, type RelacaoDependente } from "@/lib/cobrancas-por-aluno";
import { calcularGrupo, MAX_COBRANCAS_NO_GRUPO, validarSelecao, type CobrancaParaAgrupar } from "@/lib/pagamento-agrupado";
import { CartoesSalvosPainel } from "@/components/cartao/CartoesSalvosPainel";
import { PagamentosFeitos } from "@/components/financeiro/PagamentosFeitos";
import { pagarCobrancaComPixFn } from "@/services/cartao.functions";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { QrCode, Copy, Layers, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { cancelarPagamentoAgrupadoFn, criarPagamentoAgrupadoFn } from "@/services/pagamento-agrupado.functions";

export const Route = createFileRoute("/_authenticated/regularizacao")({
  head: () => ({
    meta: [
      { title: "Regularização — FlowFight Academy" },
      { name: "description", content: "Consulte e regularize suas mensalidades em aberto." },
      { property: "og:title", content: "Regularização — FlowFight Academy" },
      { property: "og:description", content: "Consulte e regularize suas mensalidades em aberto." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RegularizacaoPage,
});

const copiar = (texto: string, aviso: string) => {
  void navigator.clipboard.writeText(texto);
  toast.success(aviso);
};

function RegularizacaoPage() {
  const qc = useQueryClient();
  const criarFn = useServerFn(criarPagamentoAgrupadoFn);
  const cancelarFn = useServerFn(cancelarPagamentoAgrupadoFn);
  const pixDoMesFn = useServerFn(pagarCobrancaComPixFn);
  const pixDoMes = useMutation({
    mutationFn: (chargeId: string) => pixDoMesFn({ data: { chargeId } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["my-charges"] });
      void qc.invalidateQueries({ queryKey: ["formas-pagamento"] });
      if (r.payload) copiar(r.payload, "PIX deste mês copiado! No mês que vem a cobrança volta para o cartão.");
      else toast.success("PIX deste mês gerado. No mês que vem a cobrança volta para o cartão.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não consegui gerar o PIX."),
  });
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());

  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ["my-charges", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const meusIds = await idsDosMeusAlunos(supabase, user!.id);
      if (meusIds.length === 0) return { cobrancas: [], relacoes: new Map<string, RelacaoDependente>() };
      const { data, error } = await supabase
        .from("charges")
        .select(
          "id, amount, due_date, status, description, invoice_url, pix_qr_code, pix_copy_paste, payment_method, student_id, students(id, full_name, is_minor, cpf), enrollments(pix_automatic_status, guardians:payer_guardian_id(cpf))",
        )
        .in("status", ["pendente", "vencido"])
        .in("student_id", meusIds)
        .order("due_date");
      if (error) throw error;
      // Vínculo de cada dependente com o titular (filho(a) ou cônjuge), para rotular cada bloco.
      const { data: vinculos } = await supabase.from("guardian_students").select("student_id, relationship").in("student_id", meusIds);
      const relacoes = new Map<string, RelacaoDependente>();
      for (const v of vinculos ?? []) {
        if (v.relationship === "conjuge" || v.relationship === "filho(a)") relacoes.set(String(v.student_id), v.relationship);
      }
      return { cobrancas: data ?? [], relacoes };
    },
  });

  // Multa e juros (para mostrar o total do PIX único antes de gerar; o servidor recalcula).
  const { data: regra } = useQuery({
    queryKey: ["regra-atraso"],
    queryFn: async () => {
      const { data } = await supabase.from("academy_settings").select("multa_percent, juros_mensal_percent").limit(1).maybeSingle();
      return { multa: Number(data?.multa_percent ?? 2), jurosMensal: Number(data?.juros_mensal_percent ?? 1) };
    },
    staleTime: 10 * 60_000,
  });

  // PIX único aberto (se houver): mostra o QR e acompanha o pagamento.
  const grupos = useQuery({
    queryKey: ["grupos-abertos", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pagamentos_agrupados")
        .select("id, valor_total, vence_em, pix_copy_paste, pix_qr_code, invoice_url, pagamentos_agrupados_itens(charge_id, valor, ativo)")
        .eq("status", "aberto")
        // Só os criados por este login: para aluno comum a RLS já limita assim; para administração (na visão de aluno) ela liberaria os de todos.
        .eq("created_by", user!.id)
        .gte("vence_em", hojeISO())
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: (q) => (q.state.data?.length ? 4000 : false),
  });

  // Quando o PIX único some da lista de abertos (pago ou cancelado), atualiza as cobranças.
  const tinhaGrupo = useRef(false);
  useEffect(() => {
    const tem = (grupos.data?.length ?? 0) > 0;
    if (tinhaGrupo.current && !tem) {
      void qc.invalidateQueries({ queryKey: ["my-charges"] });
      toast.success("PIX único atualizado: confira abaixo o que ainda está em aberto.");
    }
    tinhaGrupo.current = tem;
  }, [grupos.data, qc]);

  const emGrupoAberto = useMemo(() => {
    const s = new Set<string>();
    for (const g of grupos.data ?? []) for (const i of g.pagamentos_agrupados_itens ?? []) if (i.ativo) s.add(String(i.charge_id));
    return s;
  }, [grupos.data]);

  const criar = useMutation({
    mutationFn: (chargeIds: string[]) => criarFn({ data: { chargeIds } }),
    onSuccess: () => {
      setSelecionadas(new Set());
      void qc.invalidateQueries({ queryKey: ["grupos-abertos"] });
      toast.success("PIX único gerado. É só pagar o valor total.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não consegui gerar o PIX único."),
  });
  const cancelar = useMutation({
    mutationFn: (grupoId: string) => cancelarFn({ data: { grupoId } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["grupos-abertos"] });
      toast.success("PIX único cancelado. Cada cobrança volta a ter o próprio PIX.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não consegui cancelar."),
  });

  const cobrancas = data?.cobrancas ?? [];
  const grupo = data ? agruparPorAluno(cobrancas as never, data.relacoes) : [];
  const porId = useMemo(() => new Map(cobrancas.map((c) => [c.id, c])), [cobrancas]);

  const paraAgrupar = (c: (typeof cobrancas)[number]): CobrancaParaAgrupar => ({
    id: c.id,
    amount: c.amount,
    due_date: c.due_date,
    status: c.status,
    payment_method: c.payment_method,
    pixAutomaticoAtivo: c.enrollments?.pix_automatic_status === "ativa",
    pagadorCpf: c.enrollments?.guardians?.cpf ?? c.students?.cpf ?? null,
  });
  // Pode entrar no PIX único: PIX comum, sem débito automático e fora de outro PIX único aberto.
  const elegivel = (c: (typeof cobrancas)[number]) => (c.payment_method ?? "pix") === "pix" && c.enrollments?.pix_automatic_status !== "ativa" && !emGrupoAberto.has(c.id);
  const elegiveis = cobrancas.filter(elegivel);
  const temCartao = cobrancas.some((c) => c.payment_method === "cartao_credito");

  const escolhidas = cobrancas.filter((c) => selecionadas.has(c.id));
  const validacao = escolhidas.length >= 2 ? validarSelecao(escolhidas.map(paraAgrupar)) : null;
  const previa = escolhidas.length >= 2 && validacao?.ok && regra ? calcularGrupo(escolhidas.map(paraAgrupar), hojeISO(), regra) : null;

  const alternar = (id: string) =>
    setSelecionadas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else if (n.size < MAX_COBRANCAS_NO_GRUPO) n.add(id);
      return n;
    });

  return (
    <AppShell>
      <PageHeader
        title="Regularização"
        description="Suas cobranças em aberto. Cada aluno tem o próprio PIX, e você pode juntar vários em um PIX único."
      />

      <CartoesSalvosPainel />

      {/* PIX único já gerado e ainda em aberto */}
      {grupos.data?.map((g) => (
        <section key={g.id} aria-label="PIX único em aberto" className="mb-6 overflow-hidden rounded-lg border-2 border-primary/40 bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-primary/5 px-5 py-3">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" aria-hidden />
              <h2 className="font-display text-lg">PIX único em aberto</h2>
            </div>
            <p className="text-sm text-muted-foreground">
              Vale até {dateBR(g.vence_em)} · <span className="num text-base font-semibold text-foreground">{money(g.valor_total)}</span>
            </p>
          </header>
          <div className="grid gap-5 px-5 py-4 sm:grid-cols-[auto_1fr]">
            {g.pix_qr_code ? (
              <img src={`data:image/png;base64,${g.pix_qr_code}`} alt="QR Code do PIX único" className="h-44 w-44 rounded-lg border border-border bg-white p-2" />
            ) : (
              <div className="grid h-44 w-44 place-items-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">QR Code indisponível</div>
            )}
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Paga estas cobranças de uma vez:</p>
              <ul className="space-y-1 text-sm">
                {(g.pagamentos_agrupados_itens ?? []).map((i) => {
                  const c = porId.get(String(i.charge_id));
                  return (
                    <li key={String(i.charge_id)} className="flex justify-between gap-3">
                      <span>{c?.students?.full_name ?? "Cobrança"} · vence {c ? dateBR(c.due_date) : "—"}</span>
                      <span className="num">{money(i.valor)}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap gap-2 pt-1">
                {g.pix_copy_paste && (
                  <Button onClick={() => copiar(g.pix_copy_paste!, "PIX único copiado!")}>
                    <Copy className="mr-2 h-4 w-4" />
                    Copiar PIX único
                  </Button>
                )}
                <Button variant="outline" onClick={() => cancelar.mutate(g.id)} disabled={cancelar.isPending}>
                  <X className="mr-2 h-4 w-4" />
                  Cancelar PIX único
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Pagou? A baixa das cobranças acontece sozinha em instantes. Não pague as cobranças separadas enquanto este PIX estiver aberto.</p>
            </div>
          </div>
        </section>
      ))}

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : grupo.length ? (
        <>
          {elegiveis.length >= 2 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm">
              <p>
                <strong>Pagar tudo com um PIX só:</strong> marque as cobranças que quer juntar.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelecionadas(new Set(elegiveis.slice(0, MAX_COBRANCAS_NO_GRUPO).map((c) => c.id)))}
              >
                Marcar todas
              </Button>
            </div>
          )}

          <div className="space-y-6 pb-28">
            {grupo.map((g) => (
              <section key={g.studentId} id={`aluno-${g.studentId}`} aria-labelledby={`titulo-${g.studentId}`} className="scroll-mt-24 overflow-hidden rounded-lg border border-border bg-card">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-5 py-3">
                  <div className="flex items-center gap-3">
                    <h2 id={`titulo-${g.studentId}`} className="font-display text-lg">
                      {g.nome}
                    </h2>
                    <StatusPill tone={g.tipo === "kids" ? "gold" : "muted"}>{ROTULO_TIPO[g.tipo]}</StatusPill>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {g.cobrancas.length} em aberto · <span className="num font-semibold text-foreground">{money(g.total)}</span>
                  </p>
                </header>
                <ul className="divide-y divide-border">
                  {g.cobrancas.map((c) => {
                    const st = situacaoDaCobranca(c.status, c.due_date, hojeISO());
                    const cobranca = porId.get(c.id)!;
                    const pode = elegivel(cobranca);
                    return (
                      <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                        {elegiveis.length >= 2 && (
                          <Checkbox
                            checked={selecionadas.has(c.id)}
                            disabled={!pode}
                            onCheckedChange={() => alternar(c.id)}
                            aria-label={`Juntar a cobrança de ${g.nome} com vencimento ${dateBR(c.due_date)} no PIX único`}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{cobranca.description ?? "Mensalidade"}</p>
                          <p className="text-xs text-muted-foreground">
                            Vence em {dateBR(c.due_date)}
                            {!pode && emGrupoAberto.has(c.id) && " · está no PIX único aberto"}
                            {!pode && !emGrupoAberto.has(c.id) && cobranca.payment_method === "cartao_credito" && " · cartão: débito próprio"}
                            {!pode && cobranca.enrollments?.pix_automatic_status === "ativa" && " · PIX Automático: o banco debita"}
                          </p>
                        </div>
                        <span className="num text-sm">{money(c.amount)}</span>
                        <StatusPill tone={st.tone}>{st.label}</StatusPill>
                        <div className="flex gap-2">
                          {cobranca.pix_copy_paste && (
                            <Button size="sm" variant="outline" onClick={() => copiar(cobranca.pix_copy_paste!, `PIX de ${g.nome.split(" ")[0]} copiado!`)} title={`Copiar PIX de ${g.nome}`} aria-label={`Copiar PIX de ${g.nome}`}>
                              <Copy className="mr-1.5 h-4 w-4" />Copiar PIX
                            </Button>
                          )}
                          {cobranca.pix_qr_code && (
                            <Button size="sm" variant="outline" asChild title={`Ver QR Code de ${g.nome}`}>
                              <a href={`data:image/png;base64,${cobranca.pix_qr_code}`} target="_blank" rel="noreferrer" aria-label={`Ver QR Code de ${g.nome}`}>
                                <QrCode className="mr-1.5 h-4 w-4" />QR Code
                              </a>
                            </Button>
                          )}
                          {!cobranca.pix_copy_paste && cobranca.payment_method === "cartao_credito" && !emGrupoAberto.has(c.id) && (
                            <Button size="sm" variant="outline" disabled={pixDoMes.isPending} onClick={() => pixDoMes.mutate(c.id)} title="Paga só esta cobrança por PIX; no mês que vem o cartão volta a ser cobrado">
                              {pixDoMes.isPending && pixDoMes.variables === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Pagar este mês com PIX"}
                            </Button>
                          )}
                          {cobranca.invoice_url && (
                            <Button size="sm" asChild>
                              <a href={cobranca.invoice_url} target="_blank" rel="noreferrer">
                                Pagar
                              </a>
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>

          {temCartao && (
            <p className="mb-24 rounded-lg border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
              <strong className="text-foreground">Cartão de crédito:</strong> o cartão fica guardado e cada aluno é cobrado todo mês, em um débito separado. Por exemplo, dois alunos de R$ 100 geram dois
              débitos de R$ 100. Não dá para juntar cartão no PIX único.
            </p>
          )}
        </>
      ) : (
        !grupos.data?.length && <EmptyState title="Tudo em dia" description="Você não tem nenhuma cobrança em aberto. Bom treino!" />
      )}

      <PagamentosFeitos />

      {/* Barra fixa: o que foi marcado e o botão do PIX único */}
      {selecionadas.size > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-lg backdrop-blur lg:left-64 lg:px-8">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <p className="font-medium">
                {selecionadas.size} cobrança(s) marcada(s)
                {previa && (
                  <>
                    {" "}
                    · total <span className="num text-base font-semibold">{money(previa.total)}</span>
                  </>
                )}
              </p>
              <p className={validacao && !validacao.ok ? "text-destructive" : "text-xs text-muted-foreground"}>
                {escolhidas.length < 2 ? "Marque mais uma para juntar." : validacao && !validacao.ok ? validacao.mensagem : previa && previa.itens.some((i) => i.acrescimo > 0) ? "Inclui multa e juros das cobranças vencidas." : "Um único QR Code e um copia-e-cola para tudo."}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setSelecionadas(new Set())}>
                Limpar
              </Button>
              <Button onClick={() => criar.mutate([...selecionadas])} disabled={criar.isPending || !validacao?.ok}>
                {criar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Layers className="mr-2 h-4 w-4" />}
                Pagar juntas com 1 PIX
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
