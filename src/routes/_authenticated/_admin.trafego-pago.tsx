import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DEFINICOES, ROTULO_SITUACAO, type SituacaoDaConexao } from "@/lib/trafego-pago";
import {
  removerConexaoTrafegoFn,
  salvarConexaoTrafegoFn,
  testarConexaoTrafegoFn,
  trafegoConexoesFn,
} from "@/services/trafego-pago.functions";
import type { ConexaoParaTela } from "@/services/trafego-pago.server";

export const Route = createFileRoute("/_authenticated/_admin/trafego-pago")({
  head: () => ({
    meta: [
      { title: "Tráfego pago — Progressive BJJ" },
      { name: "description", content: "Conexão do Meta Ads e do Google Ads para acompanhar o funil de vendas." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TrafegoPagoPage,
});

const TOM: Record<SituacaoDaConexao, Tone> = { nao_configurada: "muted", incompleta: "warning", salva: "gold", conectada: "success", com_erro: "danger" };
const campo = "h-9 w-full rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary";

function CartaoDaPlataforma({ conexao, chaveConfigurada }: { conexao: ConexaoParaTela; chaveConfigurada: boolean }) {
  const def = DEFINICOES[conexao.plataforma];
  const qc = useQueryClient();
  const salvarFn = useServerFn(salvarConexaoTrafegoFn);
  const testarFn = useServerFn(testarConexaoTrafegoFn);
  const removerFn = useServerFn(removerConexaoTrafegoFn);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const atualizar = () => qc.invalidateQueries({ queryKey: ["trafego-conexoes"] });

  const salvar = useMutation({
    mutationFn: () => salvarFn({ data: { plataforma: conexao.plataforma, campos: { ...conexao.publicos, ...valores } } }),
    onSuccess: (r) => {
      if (!r.ok) {
        setErros(r.erros);
        toast.error("Confira os campos destacados.");
        return;
      }
      setErros({});
      // O segredo digitado sai da memória da tela assim que o servidor o guarda.
      setValores({});
      toast.success("Dados salvos. Agora é só testar a conexão.");
      void atualizar();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar."),
  });
  const testar = useMutation({
    mutationFn: () => testarFn({ data: { plataforma: conexao.plataforma } }),
    onSuccess: (r) => {
      if (r.ok) toast.success(r.mensagem);
      else toast.error(r.mensagem);
      void atualizar();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível testar."),
  });
  const remover = useMutation({
    mutationFn: () => removerFn({ data: { plataforma: conexao.plataforma } }),
    onSuccess: () => {
      toast.success("Conexão removida.");
      setValores({});
      void atualizar();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível remover."),
  });

  const existe = conexao.situacao !== "nao_configurada";
  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-xl">{def.nome}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{def.descricao}</p>
        </div>
        <StatusPill tone={TOM[conexao.situacao]}>{ROTULO_SITUACAO[conexao.situacao]}</StatusPill>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        <strong className="text-foreground">Onde encontrar:</strong> {def.onde}
      </p>

      <form
        className="mt-4 grid gap-3 sm:grid-cols-2"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          setErros({});
          salvar.mutate();
        }}
      >
        {def.campos.map((c) => {
          const guardado = c.segredo ? conexao.segredos[c.chave] : conexao.publicos[c.chave];
          return (
            <label key={c.chave} className="text-sm">
              {c.rotulo}
              {c.obrigatorio && <span className="text-destructive"> *</span>}
              <input
                className={campo}
                type={c.segredo ? "password" : "text"}
                autoComplete="off"
                spellCheck={false}
                value={valores[c.chave] ?? (c.segredo ? "" : (guardado ?? ""))}
                placeholder={c.segredo ? (guardado ? `${guardado} (deixe em branco para manter)` : "Cole aqui") : c.placeholder}
                onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })}
              />
              <span className={`mt-0.5 block text-xs ${erros[c.chave] ? "text-destructive" : "text-muted-foreground"}`}>{erros[c.chave] ?? c.ajuda}</span>
            </label>
          );
        })}
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
          <Button type="submit" disabled={salvar.isPending || !chaveConfigurada}>
            {salvar.isPending ? "Salvando..." : "Salvar"}
          </Button>
          <Button type="button" variant="outline" disabled={!existe || testar.isPending} onClick={() => testar.mutate()}>
            {testar.isPending ? "Testando..." : "Testar conexão"}
          </Button>
          {existe && (
            <Button type="button" variant="ghost" disabled={remover.isPending} onClick={() => { if (window.confirm("Remover esta conexão? Os tokens guardados serão apagados.")) remover.mutate(); }}>
              Remover
            </Button>
          )}
        </div>
      </form>
      {conexao.teste.mensagem && (
        <p className={`mt-3 text-sm ${conexao.teste.ok ? "text-emerald-400" : "text-destructive"}`} role="status">
          {conexao.teste.mensagem}
        </p>
      )}
    </section>
  );
}

function TrafegoPagoPage() {
  const listar = useServerFn(trafegoConexoesFn);
  const { data, isPending, isError } = useQuery({ queryKey: ["trafego-conexoes"], queryFn: () => listar() });

  return (
    <AppShell>
      <PageHeader title="Tráfego pago" description="Conecte o Meta Ads e o Google Ads para o sistema acompanhar anúncios, gasto e o funil de vendas." />
      {isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : isError || !data ? (
        <p className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
          Não foi possível carregar. Confirme que a migration <code>20261206100000_trafego_pago</code> foi aplicada no banco.
        </p>
      ) : (
        <div className="space-y-6">
          {!data.chaveConfigurada && (
            <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm">
              O servidor ainda não tem a chave de cifragem (<code>TRAFEGO_CRYPTO_KEY</code>, mínimo 32 caracteres, no <code>.env</code> da VPS). Sem ela, nenhum token é salvo.
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Os tokens ficam cifrados no servidor e nunca voltam para esta tela: depois de salvar, aparecem só os 4 últimos caracteres.
          </p>
          {data.conexoes.map((c) => (
            <CartaoDaPlataforma key={c.plataforma} conexao={c} chaveConfigurada={data.chaveConfigurada} />
          ))}
          <section className="rounded-lg border border-dashed border-border bg-card/50 p-5">
            <h2 className="font-display text-xl">Funil de vendas</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Anúncio → lead → aula experimental → matrícula. Com as duas contas conectadas, o próximo passo é puxar gasto e resultado por campanha e cruzar com as
              Oportunidades e as matrículas. Em breve nesta página.
            </p>
          </section>
        </div>
      )}
    </AppShell>
  );
}
