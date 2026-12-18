import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { brl, ROTULO_DE_STATUS, TOM_DE_STATUS } from "@/lib/saas-painel";
import { assinarPlanoFn, situacaoDaAssinaturaFn } from "@/services/saas-cobranca.functions";

export const Route = createFileRoute("/_authenticated/_admin/assinatura")({
  head: () => ({ meta: [{ title: "Assinatura — FlowFight Academy" }, { name: "robots", content: "noindex" }] }),
  component: AssinaturaPage,
});

function AssinaturaPage() {
  const situacao = useServerFn(situacaoDaAssinaturaFn);
  const assinar = useServerFn(assinarPlanoFn);
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["assinatura"], queryFn: () => situacao() });
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [cpfCnpj, setCpfCnpj] = useState("");
  const [link, setLink] = useState<string | null>(null);

  const contratar = useMutation({
    mutationFn: () => assinar({ data: { planoCodigo: escolhido!, nome, email, cpfCnpj } }),
    onSuccess: (r) => {
      setLink(r.linkDaFatura);
      toast.success("Plano contratado. A fatura também chega por e-mail.");
      void qc.invalidateQueries({ queryKey: ["assinatura"] });
    },
    onError: (e: Error) => toast.error(e.message.includes("Asaas") ? "Não foi possível criar a assinatura. Confira os dados e tente de novo." : e.message),
  });

  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    if (escolhido) contratar.mutate();
  };

  return (
    <AppShell>
      <PageHeader title="Assinatura" description="Plano da sua academia no FlowFight Academy." />
      {isLoading && <Skeleton className="h-40 w-full" />}
      {error && <EmptyState title="Não foi possível abrir esta tela" description="Somente o administrador principal da academia vê a assinatura." />}
      {data && (
        <div className="space-y-8">
          <section className="rounded-xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill tone={TOM_DE_STATUS[data.status]}>{ROTULO_DE_STATUS[data.status]}</StatusPill>
              <span className="text-sm text-muted-foreground">
                {data.alunos} {data.alunos === 1 ? "aluno" : "alunos"}
                {data.limiteDeAlunos !== null ? ` de ${data.limiteDeAlunos}` : " (sem limite)"}
              </span>
            </div>
            {data.aviso && <p className="mt-3 text-sm text-foreground">{data.aviso.texto}</p>}
          </section>

          <section className="grid gap-4 md:grid-cols-3">
            {data.planos.map((p) => {
              const atual = p.codigo === data.planoAtual;
              const marcado = p.codigo === escolhido;
              return (
                <button
                  key={p.codigo}
                  type="button"
                  onClick={() => setEscolhido(p.codigo)}
                  aria-pressed={marcado}
                  className={`rounded-xl border p-5 text-left transition ${marcado ? "border-primary ring-2 ring-primary/40" : "border-border"} bg-card`}
                >
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-extrabold">{p.nome}</h2>
                    {atual && <StatusPill tone="success">Atual</StatusPill>}
                  </div>
                  <p className="num mt-3 text-3xl font-bold">
                    {brl(p.precoCentavos)}
                    <span className="text-sm font-normal text-muted-foreground"> /mês</span>
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">{p.limiteAlunos ? `Até ${p.limiteAlunos} alunos` : "Alunos ilimitados"}</p>
                </button>
              );
            })}
          </section>

          {escolhido && (
            <form onSubmit={enviar} className="max-w-xl space-y-4 rounded-xl border border-border bg-card p-5">
              <h2 className="font-display text-lg font-bold">Dados de quem paga</h2>
              <div className="space-y-1.5">
                <Label htmlFor="nome">Nome ou razão social</Label>
                <Input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} maxLength={120} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">E-mail da fatura</Label>
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc">CPF ou CNPJ</Label>
                <Input id="doc" inputMode="numeric" value={cpfCnpj} onChange={(e) => setCpfCnpj(e.target.value)} required />
              </div>
              <Button type="submit" disabled={contratar.isPending}>
                {contratar.isPending ? "Contratando…" : data.planoAtual ? "Trocar de plano" : "Contratar plano"}
              </Button>
              {link && (
                <p className="text-sm">
                  <a className="underline" href={link} target="_blank" rel="noreferrer">
                    Abrir a fatura para pagar
                  </a>
                </p>
              )}
            </form>
          )}
        </div>
      )}
    </AppShell>
  );
}
