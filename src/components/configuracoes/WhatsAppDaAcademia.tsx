import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { removerWhatsAppFn, salvarWhatsAppFn, statusWhatsAppFn } from "@/services/integracoes.functions";

/** WhatsApp (Evolution API) PRÓPRIO da academia: os avisos saem do número dela. Sem isso, nenhum aviso de WhatsApp é enviado. */
export function WhatsAppDaAcademia() {
  const queryClient = useQueryClient();
  const status = useServerFn(statusWhatsAppFn);
  const salvar = useServerFn(salvarWhatsAppFn);
  const remover = useServerFn(removerWhatsAppFn);
  const [url, setUrl] = useState("");
  const [instance, setInstance] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [numeroDono, setNumeroDono] = useState("");

  const { data, isLoading } = useQuery({ queryKey: ["whatsapp-da-academia"], queryFn: () => status() });
  const atualizar = () => void queryClient.invalidateQueries({ queryKey: ["whatsapp-da-academia"] });

  const gravar = useMutation({
    mutationFn: () => salvar({ data: { url, instance, apiKey, ...(numeroDono.trim() ? { numeroDono } : {}) } }),
    onSuccess: () => {
      setApiKey("");
      toast.success("WhatsApp salvo.");
      atualizar();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const apagar = useMutation({
    mutationFn: () => remover(),
    onSuccess: () => {
      toast.success("WhatsApp removido.");
      atualizar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || !data) return <Skeleton className="h-48 w-full" />;
  const completo = url.trim() && instance.trim() && apiKey.trim().length >= 8;

  return (
    <section className="max-w-2xl space-y-4 rounded-lg border border-border bg-card p-6">
      <div>
        <h2 className="text-lg">WhatsApp da academia</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Os avisos de cobrança, aulas e recados saem do SEU número, pela sua Evolution API. Depois de salvar, conecte o aparelho na tela de avisos.
        </p>
      </div>
      <p className="text-sm">
        Situação:{" "}
        <strong>
          {data.usaServidor ? "usando o WhatsApp do servidor" : data.configurado ? `configurado (instância ${data.instance})` : "não configurado: nenhum aviso é enviado"}
        </strong>
      </p>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          gravar.mutate();
        }}
      >
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={data.url ?? "https://evolution.suaacademia.com.br"} className="sm:col-span-2" />
        <Input value={instance} onChange={(e) => setInstance(e.target.value)} placeholder={data.instance ?? "Nome da instância"} />
        <Input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Chave da Evolution" />
        <Input
          inputMode="tel"
          value={numeroDono}
          onChange={(e) => setNumeroDono(e.target.value)}
          placeholder={data.numeroDono ? `Dono: ${data.numeroDono}` : "WhatsApp do dono (avisos de loja e matrícula)"}
          className="sm:col-span-2"
        />
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" disabled={gravar.isPending || !completo}>
            {gravar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
          </Button>
          {data.configurado && !data.usaServidor && (
            <Button type="button" variant="outline" disabled={apagar.isPending} onClick={() => apagar.mutate()}>
              Remover
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
