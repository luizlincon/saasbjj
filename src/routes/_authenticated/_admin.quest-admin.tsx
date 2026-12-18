import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { ParametrosAdmin } from "@/components/quest/ParametrosAdmin";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { dateBR } from "@/lib/format";

/** As abas pesadas só baixam quando a administração as abre (a de Parâmetros, a primeira, carrega junto com a página). */
const AjusteDeGasAdmin = lazy(() => import("@/components/quest/AjusteDeGasAdmin").then((m) => ({ default: m.AjusteDeGasAdmin })));
const AuditoriaAdmin = lazy(() => import("@/components/quest/AuditoriaAdmin").then((m) => ({ default: m.AuditoriaAdmin })));
const BausAdmin = lazy(() => import("@/components/quest/BausAdmin").then((m) => ({ default: m.BausAdmin })));
const MedalhasAdmin = lazy(() => import("@/components/quest/MedalhasAdmin").then((m) => ({ default: m.MedalhasAdmin })));

export const Route = createFileRoute("/_authenticated/_admin/quest-admin")({
  head: () => ({
    meta: [
      { title: "FlowFight Quest (administração) — FlowFight Academy" },
      { name: "description", content: "Desafios Kids, tarefas, pontuação e aprovações do FlowFight Quest." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: QuestAdminPage,
});

// As tabelas do Quest ainda não estão em `types.ts` (gerado): a administração acessa pela regra de linha (RLS: só admin escreve).
const db = supabase as unknown as { from: (t: string) => any };

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

interface Config {
  ativo: boolean;
  dias_semana: number[];
  gas_por_desafio: number;
  max_tentativas: number;
  bloqueio_minutos: number;
}
interface Tarefa {
  id: string;
  titulo: string;
  orientacao: string;
  idade_min: number;
  idade_max: number;
  gas: number | null;
  ativa: boolean;
}
interface Aprovacao {
  id: string;
  resultado: string;
  created_at: string;
  students: { full_name: string } | null;
}

const RESULTADO: Record<string, string> = { aprovado: "Aprovado", token_errado: "TOKEN incorreto", bloqueado: "Bloqueado (muitas tentativas)", sem_telefone: "Responsável sem telefone" };
const campo = "h-9 w-full rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary";

function ConfiguracaoCard({ inicial }: { inicial: Config }) {
  const qc = useQueryClient();
  const [c, setC] = useState(inicial);
  useEffect(() => setC(inicial), [inicial]);
  const salvar = useMutation({
    mutationFn: async () => {
      const { error } = await db.from("quest_config").upsert({ id: true, ...c, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Configuração salva.");
      void qc.invalidateQueries({ queryKey: ["quest-admin"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar."),
  });
  const alternarDia = (d: number) => setC({ ...c, dias_semana: c.dias_semana.includes(d) ? c.dias_semana.filter((x) => x !== d) : [...c.dias_semana, d].sort() });

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="font-display text-xl">Desafios Kids</h2>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={c.ativo} onChange={(e) => setC({ ...c, ativo: e.target.checked })} />
        Desafios ligados
      </label>
      <p className="mt-4 text-sm font-medium">Dias de distribuição ({c.dias_semana.length} {c.dias_semana.length === 1 ? "desafio" : "desafios"} por semana)</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {DIAS.map((nome, d) => (
          <button key={d} type="button" aria-pressed={c.dias_semana.includes(d)} onClick={() => alternarDia(d)} className={`rounded-md border px-3 py-1.5 text-sm ${c.dias_semana.includes(d) ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`}>
            {nome}
          </button>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          GÁS por desafio aprovado
          <input className={campo} type="number" min={0} max={100} value={c.gas_por_desafio} onChange={(e) => setC({ ...c, gas_por_desafio: Number(e.target.value) })} />
        </label>
        <label className="text-sm">
          Erros de TOKEN até bloquear
          <input className={campo} type="number" min={1} max={20} value={c.max_tentativas} onChange={(e) => setC({ ...c, max_tentativas: Number(e.target.value) })} />
        </label>
        <label className="text-sm">
          Minutos de bloqueio
          <input className={campo} type="number" min={1} max={1440} value={c.bloqueio_minutos} onChange={(e) => setC({ ...c, bloqueio_minutos: Number(e.target.value) })} />
        </label>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Cada presença continua valendo o GÁS definido na aba Parâmetros: o desafio complementa a presença, nunca a substitui.</p>
      <Button className="mt-4" disabled={salvar.isPending} onClick={() => salvar.mutate()}>
        {salvar.isPending ? "Salvando..." : "Salvar configuração"}
      </Button>
    </section>
  );
}

const NOVA: Omit<Tarefa, "id" | "ativa"> = { titulo: "", orientacao: "", idade_min: 4, idade_max: 15, gas: null };

function TarefasCard({ tarefas }: { tarefas: Tarefa[] }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState<(Omit<Tarefa, "id" | "ativa"> & { id?: string }) | null>(null);
  const invalidar = () => qc.invalidateQueries({ queryKey: ["quest-admin"] });
  const salvar = useMutation({
    mutationFn: async () => {
      if (!editando) return;
      const { id, ...resto } = editando;
      const linha = { ...resto, titulo: resto.titulo.trim(), orientacao: resto.orientacao.trim(), updated_at: new Date().toISOString() };
      const { error } = id ? await db.from("quest_tarefas").update(linha).eq("id", id) : await db.from("quest_tarefas").insert(linha);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tarefa salva.");
      setEditando(null);
      void invalidar();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar a tarefa."),
  });
  const ativar = useMutation({
    mutationFn: async (t: Tarefa) => {
      const { error } = await db.from("quest_tarefas").update({ ativa: !t.ativa, updated_at: new Date().toISOString() }).eq("id", t.id);
      if (error) throw error;
    },
    onSuccess: () => void invalidar(),
    onError: (e: Error) => toast.error(e.message || "Não foi possível alterar."),
  });

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl">Tarefas</h2>
        <Button size="sm" onClick={() => setEditando({ ...NOVA })}>
          Nova tarefa
        </Button>
      </div>
      {editando && (
        <form
          className="mt-4 grid gap-3 rounded-md border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate();
          }}
        >
          <label className="text-sm">
            Título
            <input className={campo} required minLength={3} maxLength={80} value={editando.titulo} onChange={(e) => setEditando({ ...editando, titulo: e.target.value })} />
          </label>
          <label className="text-sm">
            Orientação para a criança
            <textarea className={`${campo} h-20 py-2`} required minLength={3} maxLength={400} value={editando.orientacao} onChange={(e) => setEditando({ ...editando, orientacao: e.target.value })} />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              Idade mínima
              <input className={campo} type="number" min={0} max={30} value={editando.idade_min} onChange={(e) => setEditando({ ...editando, idade_min: Number(e.target.value) })} />
            </label>
            <label className="text-sm">
              Idade máxima
              <input className={campo} type="number" min={0} max={30} value={editando.idade_max} onChange={(e) => setEditando({ ...editando, idade_max: Number(e.target.value) })} />
            </label>
            <label className="text-sm">
              GÁS (vazio = padrão)
              <input className={campo} type="number" min={0} max={100} value={editando.gas ?? ""} onChange={(e) => setEditando({ ...editando, gas: e.target.value === "" ? null : Number(e.target.value) })} />
            </label>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={salvar.isPending || editando.idade_min > editando.idade_max}>
              {salvar.isPending ? "Salvando..." : "Salvar tarefa"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
      <ul className="mt-4 divide-y divide-border">
        {tarefas.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-medium ${t.ativa ? "" : "text-muted-foreground line-through"}`}>{t.titulo}</p>
              <p className="text-xs text-muted-foreground">
                {t.idade_min} a {t.idade_max} anos · {t.gas === null ? "GÁS padrão" : `${t.gas} GÁS`}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditando({ ...t })}>
              Editar
            </Button>
            <Button size="sm" variant="outline" disabled={ativar.isPending} onClick={() => ativar.mutate(t)}>
              {t.ativa ? "Desativar" : "Ativar"}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuestAdminPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ["quest-admin"],
    queryFn: async () => {
      const [config, tarefas, aprovacoes] = await Promise.all([
        db.from("quest_config").select("ativo, dias_semana, gas_por_desafio, max_tentativas, bloqueio_minutos").maybeSingle(),
        db.from("quest_tarefas").select("id, titulo, orientacao, idade_min, idade_max, gas, ativa").order("created_at"),
        db.from("quest_aprovacoes").select("id, resultado, created_at, students(full_name)").order("created_at", { ascending: false }).limit(40),
      ]);
      for (const r of [config, tarefas, aprovacoes]) if (r.error) throw r.error;
      return { config: config.data as Config | null, tarefas: (tarefas.data ?? []) as Tarefa[], aprovacoes: (aprovacoes.data ?? []) as Aprovacao[] };
    },
  });

  return (
    <AppShell>
      <PageHeader title="FlowFight Quest" description="Parâmetros do jogo, desafios Kids, medalhas, baús, ajuste de GÁS e a auditoria de tudo." />
      <Tabs defaultValue="parametros" className="space-y-5">
        <TabsList className="h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="parametros">Parâmetros</TabsTrigger>
          <TabsTrigger value="desafios">Desafios</TabsTrigger>
          <TabsTrigger value="medalhas">Medalhas</TabsTrigger>
          <TabsTrigger value="baus">Baús e itens</TabsTrigger>
          <TabsTrigger value="gas">Ajuste de GÁS</TabsTrigger>
          <TabsTrigger value="auditoria">Auditoria</TabsTrigger>
        </TabsList>

        <TabsContent value="parametros" className="space-y-6">
          <ParametrosAdmin />
        </TabsContent>

        <TabsContent value="desafios">
          {isPending && !isError ? (
            <Skeleton className="h-64 w-full" />
          ) : isError || !data?.config ? (
            <EmptyState title="Os desafios ainda não foram ativados" description="Aplique a migration 20261205110000_quest_desafios no banco para liberar esta tela." />
          ) : (
            <div className="space-y-6">
              <ConfiguracaoCard inicial={data.config} />
              <TarefasCard tarefas={data.tarefas} />
              <section className="rounded-lg border border-border bg-card p-5">
                <h2 className="font-display text-xl">Aprovações recentes</h2>
                {data.aprovacoes.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">Nenhuma tentativa de aprovação ainda.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-border">
                    {data.aprovacoes.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0 truncate">{a.students?.full_name ?? "Aluno"}</span>
                        <span className={a.resultado === "aprovado" ? "text-emerald-400" : "text-muted-foreground"}>{RESULTADO[a.resultado] ?? a.resultado}</span>
                        <span className="num shrink-0 text-xs text-muted-foreground">{dateBR(a.created_at.slice(0, 10))}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </TabsContent>

        <TabsContent value="medalhas" className="space-y-6">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <MedalhasAdmin />
          </Suspense>
        </TabsContent>

        <TabsContent value="baus" className="space-y-6">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <BausAdmin />
          </Suspense>
        </TabsContent>

        <TabsContent value="gas">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <AjusteDeGasAdmin />
          </Suspense>
        </TabsContent>

        <TabsContent value="auditoria">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <AuditoriaAdmin />
          </Suspense>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}
