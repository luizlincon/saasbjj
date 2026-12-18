import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { removerAsaasFn, salvarAsaasFn, statusAsaasFn } from "@/services/integracoes.functions";

/** Cada academia usa a PRÓPRIA conta do Asaas. A chave entra uma vez e nunca volta (a tela mostra só o final). */
export function AsaasDaAcademia() {
  const queryClient = useQueryClient();
  const status = useServerFn(statusAsaasFn);
  const salvar = useServerFn(salvarAsaasFn);
  const remover = useServerFn(removerAsaasFn);
  const [chave, setChave] = useState("");
  const [token, setToken] = useState<string | null>(null);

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
          {data.chaveFinal ? `configurado (chave terminada em ${data.chaveFinal})` : data.usaChaveGlobal ? "usando a chave do servidor" : "não configurado"}
        </strong>
      </p>

      {!data.chaveDeCifragemConfigurada && (
        <p className="text-sm text-destructive">
          O servidor ainda não tem a chave de cifragem (<code>SEGREDOS_CRYPTO_KEY</code>, mínimo 32 caracteres). Sem ela nada é salvo.
        </p>
      )}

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
        {data.chaveFinal && (
          <Button type="button" variant="outline" disabled={apagar.isPending} onClick={() => apagar.mutate()}>
            Remover
          </Button>
        )}
      </form>

      {token && (
        <div className="space-y-2 rounded-md border border-border bg-background p-4 text-sm">
          <p className="font-medium">Agora configure o webhook no painel do Asaas (aparece só desta vez):</p>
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
