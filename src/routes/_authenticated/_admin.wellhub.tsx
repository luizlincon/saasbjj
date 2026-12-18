import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { weekdaysLabel } from "@/lib/checkmat";
import { quandoTexto } from "@/lib/wellhub";
import { wellhubAgendamentosFn, wellhubResumoFn, wellhubSalvarTurmaFn, wellhubTurmasFn } from "@/services/wellhub.functions";

export const Route = createFileRoute("/_authenticated/_admin/wellhub")({
  head: () => ({
    meta: [
      { title: "Wellhub — FlowFight Academy" },
      { name: "description", content: "Agendamentos do Wellhub e aviso aos professores." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WellhubPage,
});

function WellhubPage() {
  return (
    <AppShell>
      <PageHeader title="Wellhub" description="Agendamentos feitos por clientes do Wellhub e o aviso aos professores." />
      <Tabs defaultValue="agendamentos">
        <TabsList>
          <TabsTrigger value="agendamentos">Agendamentos</TabsTrigger>
          <TabsTrigger value="turmas">Turmas</TabsTrigger>
          <TabsTrigger value="conexao">Conexão</TabsTrigger>
        </TabsList>
        <TabsContent value="agendamentos" className="mt-5"><Agendamentos /></TabsContent>
        <TabsContent value="turmas" className="mt-5"><Turmas /></TabsContent>
        <TabsContent value="conexao" className="mt-5"><Conexao /></TabsContent>
      </Tabs>
    </AppShell>
  );
}

const ROTULO_EVENTO: Record<string, string> = {
  "booking-requested": "Agendamento",
  "booking-canceled": "Cancelado",
  "booking-late-canceled": "Cancelado em cima da hora",
  "checkin-booking-occurred": "Check-in",
  checkin: "Check-in",
};

function Agendamentos() {
  const buscar = useServerFn(wellhubAgendamentosFn);
  const { data, isLoading, isError } = useQuery({ queryKey: ["wellhub-agendamentos"], queryFn: () => buscar(), refetchInterval: 60_000 });
  if (isLoading) return <Skeleton className="h-48 w-full" />;
  if (isError) return <p className="text-sm text-destructive">Não consegui carregar os agendamentos.</p>;
  if (!data?.length)
    return <EmptyState title="Nenhum agendamento ainda" description="Quando alguém agendar uma aula pelo Wellhub, ela aparece aqui e os professores são avisados. Veja a aba Conexão para ligar." />;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card">
      {data.map((a) => {
        const q = quandoTexto(a.inicio);
        return (
          <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{a.usuario_nome ?? "Cliente Wellhub"}</p>
              <p className="text-xs text-muted-foreground">
                {a.classes?.name ?? (a.wellhub_class_id ? `Aula ${a.wellhub_class_id} (turma não ligada)` : "Turma a confirmar")} · {q.data} · {q.hora}
              </p>
            </div>
            <span className="text-xs text-muted-foreground">{ROTULO_EVENTO[a.tipo] ?? a.tipo}</span>
            <StatusPill tone={a.status === "cancelado" ? "muted" : a.status === "compareceu" ? "success" : "warning"}>
              {a.status === "recebido" ? "Agendada" : a.status === "cancelado" ? "Cancelada" : a.status === "compareceu" ? "Compareceu" : "Outro"}
            </StatusPill>
            {a.tipo === "booking-requested" && (
              <span className="text-xs text-muted-foreground">{a.avisado_em ? "Professores avisados" : "Sem aviso"}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Turmas() {
  const qc = useQueryClient();
  const buscar = useServerFn(wellhubTurmasFn);
  const salvar = useServerFn(wellhubSalvarTurmaFn);
  const { data, isLoading } = useQuery({ queryKey: ["wellhub-turmas"], queryFn: () => buscar() });
  const mutar = useMutation({
    mutationFn: (v: { classId: string; ativo: boolean; wellhubClassId: string; vagas: number }) =>
      salvar({ data: { classId: v.classId, ativo: v.ativo, wellhubClassId: v.wellhubClassId, vagas: v.vagas } }),
    onSuccess: () => {
      toast.success("Turma atualizada.");
      void qc.invalidateQueries({ queryKey: ["wellhub-turmas"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (isLoading) return <Skeleton className="h-48 w-full" />;
  if (!data?.length) return <EmptyState title="Nenhuma turma ativa" description="Cadastre as turmas em Turmas para ligá-las ao Wellhub." />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Ligue cada turma que aparece no Wellhub ao código da aula que o Wellhub informa nos agendamentos. Sem essa ligação o aviso sai assim mesmo, sem o nome da turma.
      </p>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {data.map((t) => (
          <LinhaTurma key={t.id} turma={t} ocupado={mutar.isPending} onSalvar={(v) => mutar.mutate({ classId: t.id, ...v })} />
        ))}
      </ul>
    </div>
  );
}

function LinhaTurma({
  turma,
  ocupado,
  onSalvar,
}: {
  turma: { id: string; name: string; start_time: string; weekdays: number[]; ligacao: { wellhub_class_id: string | null; vagas: number; ativo: boolean } | null };
  ocupado: boolean;
  onSalvar: (v: { ativo: boolean; wellhubClassId: string; vagas: number }) => void;
}) {
  const [ativo, setAtivo] = useState(turma.ligacao?.ativo ?? false);
  const [codigo, setCodigo] = useState(turma.ligacao?.wellhub_class_id ?? "");
  const [vagas, setVagas] = useState(String(turma.ligacao?.vagas ?? 5));
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{turma.name}</p>
        <p className="text-xs text-muted-foreground">
          {weekdaysLabel(turma.weekdays)} · {turma.start_time.slice(0, 5)}
        </p>
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <Switch checked={ativo} onCheckedChange={setAtivo} aria-label={`Oferecer ${turma.name} no Wellhub`} /> No Wellhub
      </label>
      <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Código da aula no Wellhub" className="w-52" maxLength={80} aria-label="Código da aula no Wellhub" />
      <Input value={vagas} onChange={(e) => setVagas(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="w-20" aria-label="Vagas" />
      <Button size="sm" variant="outline" disabled={ocupado} onClick={() => onSalvar({ ativo, wellhubClassId: codigo, vagas: Math.min(200, Number(vagas || 0)) })}>
        Salvar
      </Button>
    </li>
  );
}

function Conexao() {
  const buscar = useServerFn(wellhubResumoFn);
  const { data, isLoading } = useQuery({ queryKey: ["wellhub-resumo"], queryFn: () => buscar() });
  if (isLoading || !data) return <Skeleton className="h-48 w-full" />;
  const Marca = ({ ok }: { ok: boolean }) => (ok ? <Check className="h-4 w-4 text-emerald-500" aria-label="Pronto" /> : <X className="h-4 w-4 text-destructive" aria-label="Pendente" />);
  const itens: Array<{ ok: boolean; titulo: string; texto: string }> = [
    { ok: data.segredoConfigurado, titulo: "Segredo dos avisos", texto: "Entregue pelo Wellhub ao cadastrar o aviso. Fica no servidor (WELLHUB_WEBHOOK_SECRET); sem ele a rota recusa tudo." },
    { ok: data.chaveApiConfigurada, titulo: "Chave da API do Wellhub", texto: "Necessária para publicar as aulas e CONFIRMAR agendamentos (WELLHUB_API_TOKEN). Ainda não usada pelo sistema." },
    { ok: !!data.idAcademia, titulo: "ID da academia", texto: data.idAcademia ? `Configurado: ${data.idAcademia}.` : "Informe em WELLHUB_GYM_ID (857420)." },
    { ok: data.turmasLigadas > 0, titulo: "Turmas ligadas", texto: `${data.turmasLigadas} turma(s) ligada(s) ao Wellhub.` },
    { ok: data.recebidos > 0, titulo: "Avisos recebidos", texto: data.recebidos ? `${data.recebidos} evento(s), o último em ${new Date(data.ultimoEm ?? "").toLocaleString("pt-BR")}.` : "Nenhum aviso chegou ainda." },
  ];
  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-border bg-card">
        <header className="border-b border-border px-5 py-3"><h2 className="font-display text-lg">Endereço dos avisos</h2></header>
        <div className="flex flex-wrap items-center gap-3 px-5 py-4">
          <code className="min-w-0 flex-1 break-all rounded bg-muted/20 px-3 py-2 text-sm">{data.urlDoAviso}</code>
          <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(data.urlDoAviso).then(() => toast.success("Endereço copiado!"), () => toast.error("Não consegui copiar."))}>
            <Copy className="mr-2 h-4 w-4" />Copiar
          </Button>
        </div>
        <p className="px-5 pb-4 text-xs text-muted-foreground">Passe este endereço ao Wellhub ao pedir a integração: é para onde eles enviam agendamentos, cancelamentos e check-ins.</p>
      </section>
      <section className="rounded-lg border border-border bg-card">
        <header className="border-b border-border px-5 py-3"><h2 className="font-display text-lg">Situação</h2></header>
        <ul className="divide-y divide-border">
          {itens.map((i) => (
            <li key={i.titulo} className="flex items-start gap-3 px-5 py-3.5">
              <span className="mt-0.5"><Marca ok={i.ok} /></span>
              <div>
                <p className="text-sm font-medium">{i.titulo}</p>
                <p className="text-xs text-muted-foreground">{i.texto}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <p className="rounded-lg border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
        <strong className="text-foreground">Atenção:</strong> hoje o sistema recebe o agendamento e avisa os professores. Confirmar o agendamento no Wellhub (o parceiro tem 15 minutos, senão o
        pedido é recusado sozinho) e publicar a grade de aulas dependem da chave da API e da integração aprovada pelo Wellhub, e ainda não estão ligadas.
      </p>
    </div>
  );
}
