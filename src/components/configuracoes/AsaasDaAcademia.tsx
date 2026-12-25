import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AbrirContaAsaas } from "@/components/configuracoes/AbrirContaAsaas";
import { removerAsaasFn, salvarAsaasFn, statusAsaasFn } from "@/services/integracoes.functions";

/** Link de indicação do FlowFight no Asaas (cadastro por aqui conta como indicação). */
const LINK_DE_INDICACAO_ASAAS = "https://www.asaas.com/r/52bd205e-af6d-4884-a038-7ab581bf90e1";

/** Abertura de conta Asaas (link de indicação e subconta) SUSPENSA em 25/12/2026. Para religar, mude para `true`. */
const ABERTURA_DE_CONTA_ASAAS: boolean = false;

/** Cada academia usa a PRÓPRIA conta do Asaas. A chave entra uma vez e nunca volta (a tela mostra só o final). */
export function AsaasDaAcademia() {
  const queryClient = useQueryClient();
  const status = useServerFn(statusAsaasFn);
  const salvar = useServerFn(salvarAsaasFn);
  const remover = useServerFn(removerAsaasFn);
  const [chave, setChave] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [emailDeAtivacao, setEmailDeAtivacao] = useState<string | null>(null);
  const [jaTenhoConta, setJaTenhoConta] = useState(false);

  const { data, isLoading } = useQuery({ queryKey: ["asaas-da-academia"], queryFn: () => status() });

  const gravar = useMutation({
    mutationFn: () => salvar({ data: { apiKey: chave } }),
    onSuccess: (r) => {
      setToken(r.tokenDoWebhook);
      setChave("");
      toast.success("Chave do Asaas salva.");
      void queryClient.invalidateQueries({ queryKey: ["asaas-da-academia"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const apagar = useMutation({
    mutationFn: () => remover(),
    onSuccess: () => {
      setToken(null);
      toast.success("Chave removida.");
      void queryClient.invalidateQueries({ queryKey: ["asaas-da-academia"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || !data) return <Skeleton className="h-48 w-full" />;
  const urlDoWebhook = `${typeof window === "undefined" ? "" : window.location.origin}/api/public/asaas-webhook`;
  const copiar = (texto: string) => void navigator.clipboard.writeText(texto).then(() => toast.success("Copiado."));

  return (
    <section className="max-w-2xl space-y-4 rounded-lg border border-border bg-card p-6">
      <div>
        <h2 className="text-lg">Pagamentos (Asaas)</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Os pagamentos dos seus alunos caem na SUA conta do Asaas. Cole aqui a chave de API dela (Asaas &gt; Integrações).
        </p>
      </div>

      <p className="text-sm">
        Situação:{" "}
        <strong>
          {data.subconta ? "conta aberta pelo FlowFight" : data.chaveFinal ? `configurado (chave terminada em ${data.chaveFinal})` : data.usaChaveGlobal ? "usando a chave do servidor" : "não configurado"}
        </strong>
      </p>

      {ABERTURA_DE_CONTA_ASAAS && !data.configurado && (
        <div className="space-y-2 rounded-md border border-border bg-background p-4 text-sm">
          <p className="font-medium">Ainda não tem conta no Asaas?</p>
          <p className="text-muted-foreground">
            Abra pelo nosso link e aproveite o bônus de R$ 50,00 para experimentar. Depois, volte aqui e cole a chave de API.
          </p>
          <Button asChild variant="outline" className="min-h-11">
            <a href={LINK_DE_INDICACAO_ASAAS} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" /> Abrir conta no Asaas
            </a>
          </Button>
          <p className="text-xs text-muted-foreground">Link de indicação do FlowFight. As condições do bônus são definidas pelo Asaas.</p>
        </div>
      )}

      {!data.chaveDeCifragemConfigurada && (
        <p className="text-sm text-destructive">
          O servidor ainda não tem a chave de cifragem (<code>SEGREDOS_CRYPTO_KEY</code>, mínimo 32 caracteres). Sem ela nada é salvo.
        </p>
      )}

      {emailDeAtivacao && (
        <p className="rounded-md border border-border bg-background p-3 text-sm">
          Conta aberta. O Asaas enviou um e-mail para <strong>{emailDeAtivacao}</strong>: defina a senha e envie os documentos para liberar os recebimentos.
        </p>
      )}

      {ABERTURA_DE_CONTA_ASAAS && !data.configurado && data.podeCriarSubconta && !jaTenhoConta ? (
        <>
          <AbrirContaAsaas
            aoCriar={(r) => {
              setEmailDeAtivacao(r.emailDeAtivacao);
              setToken(r.tokenDoWebhook);
            }}
          />
          <button type="button" className="text-sm underline" onClick={() => setJaTenhoConta(true)}>
            Já tenho conta no Asaas
          </button>
        </>
      ) : (
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          gravar.mutate();
        }}
      >
        <Input
          type="password"
          autoComplete="off"
          value={chave}
          onChange={(e) => setChave(e.target.value)}
          placeholder={data.chaveFinal ? "Cole uma nova chave para trocar" : "Chave de API do Asaas"}
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={gravar.isPending || chave.trim().length < 20}>
          {gravar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
        </Button>
        {data.chaveFinal && !data.subconta && (
          <Button type="button" variant="outline" disabled={apagar.isPending} onClick={() => apagar.mutate()}>
            Remover
          </Button>
        )}
      </form>
      )}

      {token && (
        <div className="space-y-2 rounded-md border border-border bg-background p-4 text-sm">
          <p className="font-medium">Configure o webhook no painel do Asaas (aparece só desta vez):</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all text-xs">URL: {urlDoWebhook}</code>
            <Button type="button" size="sm" variant="outline" aria-label="Copiar a URL" onClick={() => copiar(urlDoWebhook)}><Copy className="h-3.5 w-3.5" /></Button>
          </div>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all text-xs">Token de autenticação: {token}</code>
            <Button type="button" size="sm" variant="outline" aria-label="Copiar o token" onClick={() => copiar(token)}><Copy className="h-3.5 w-3.5" /></Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Marque os eventos de cobrança (pagamento recebido, confirmado, vencido, estornado e excluído). Se perder o token, salve a chave de novo para gerar outro.
          </p>
        </div>
      )}
    </section>
  );
}
