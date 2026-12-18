import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TesteDeEnvio } from "@/components/avisos/TesteDeEnvio";
import { desconectarWhatsApp, estadoDoWhatsApp, gerarQrDoWhatsApp } from "@/services/avisos/avisos.functions";

export const Route = createFileRoute("/_authenticated/_admin/whatsapp")({
  head: () => ({
    meta: [
      { title: "WhatsApp — FlowFight Academy" },
      { name: "description", content: "Conexão do WhatsApp Business para os avisos de cobrança." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WhatsAppPage,
});

function WhatsAppPage() {
  const qc = useQueryClient();
  const estadoFn = useServerFn(estadoDoWhatsApp);
  const qrFn = useServerFn(gerarQrDoWhatsApp);
  const desconectarFn = useServerFn(desconectarWhatsApp);
  const [qr, setQr] = useState<{ imagem: string | null; codigo: string | null } | null>(null);

  const estado = useQuery({
    queryKey: ["whatsapp-estado"],
    queryFn: () => estadoFn(),
    // Enquanto o QR está na tela, confere a cada 3 s se o celular já pareou.
    refetchInterval: (q) => (qr || q.state.data?.estado === "conectando" ? 3000 : 20000),
  });

  const gerar = useMutation({
    mutationFn: () => qrFn(),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      if (r.estado === "conectado") {
        setQr(null);
        toast.success("O WhatsApp já está conectado.");
      } else {
        setQr({ imagem: r.qr, codigo: r.codigoPareamento });
      }
      void qc.invalidateQueries({ queryKey: ["whatsapp-estado"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não consegui gerar o QR Code."),
  });

  const desconectar = useMutation({
    mutationFn: () => desconectarFn(),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(r.erro ?? "Não consegui desconectar.");
        return;
      }
      toast.success("WhatsApp desconectado.");
      setQr(null);
      void qc.invalidateQueries({ queryKey: ["whatsapp-estado"] });
    },
  });

  const d = estado.data;
  const conectado = d?.estado === "conectado";
  if (conectado && qr) setQr(null);

  return (
    <AppShell>
      <PageHeader
        title="WhatsApp"
        description="Conecte o WhatsApp Business da sua academia. Depois de conectado, os avisos saem sozinhos: véspera do vencimento, dia do vencimento e quando o aluno está em atraso."
      />

      {estado.isLoading || !d ? (
        <Skeleton className="h-40" />
      ) : !d.configurado ? (
        <section className="rounded-xl border border-border bg-card p-4 text-sm">
          <p className="font-semibold">Falta configurar o servidor</p>
          <p className="mt-1 text-muted-foreground">
            O servidor ainda não tem os dados da Evolution API (endereço, chave e nome da instância). Peça para configurar e volte aqui.
          </p>
        </section>
      ) : (
        <>
          <section className="rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold">Situação:</span>
              <StatusPill tone={conectado ? "success" : d.estado === "indisponivel" ? "danger" : "warning"}>{
                  conectado
                    ? "Conectado"
                    : d.estado === "conectando"
                      ? "Aguardando leitura do QR Code"
                      : d.estado === "desconectado"
                        ? "Desconectado"
                        : "Servidor do WhatsApp fora do ar"
                }</StatusPill>
              {d.provedor !== "evolution" && (
                <span className="text-xs text-destructive">
                  Atenção: o envio automático só liga quando o servidor está com o WhatsApp em “evolution”.
                </span>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {!conectado && (
                <Button onClick={() => gerar.mutate()} disabled={gerar.isPending}>
                  {gerar.isPending ? "Gerando…" : qr ? "Gerar novo QR Code" : "Conectar WhatsApp"}
                </Button>
              )}
              {conectado && (
                <Button variant="outline" onClick={() => desconectar.mutate()} disabled={desconectar.isPending}>
                  Desconectar
                </Button>
              )}
            </div>

            {qr && !conectado && (
              <div className="mt-5 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
                {qr.imagem ? (
                  <img src={qr.imagem} alt="QR Code do WhatsApp" className="h-64 w-64 rounded-lg border border-border bg-white p-2" />
                ) : (
                  <p className="text-sm text-muted-foreground">QR Code indisponível; use o código ao lado.</p>
                )}
                <ol className="list-decimal space-y-1 pl-5 text-sm">
                  <li>No celular da FlowFight, abra o WhatsApp Business.</li>
                  <li>Toque em <strong>Configurações → Dispositivos conectados</strong>.</li>
                  <li>Toque em <strong>Conectar dispositivo</strong> e aponte a câmera para este QR Code.</li>
                  {qr.codigo && (
                    <li>
                      Ou use o código: <strong className="num tracking-widest">{qr.codigo}</strong>
                    </li>
                  )}
                  <li className="text-muted-foreground">O QR Code expira em cerca de 1 minuto; se vencer, gere outro. A tela atualiza sozinha quando conectar.</li>
                </ol>
              </div>
            )}
          </section>

          <section className="mt-6 rounded-xl border border-border bg-card p-4 text-sm">
            <h2 className="mb-2 font-semibold">Quando o WhatsApp dispara</h2>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Na véspera do vencimento do PIX (lembrete);</li>
              <li>No dia do vencimento;</li>
              <li>Quando o aluno está em atraso;</li>
              <li>Sempre entre 8h e 20h (horário de Brasília), sem repetir a mesma mensagem.</li>
            </ul>
            <p className="mt-2 text-muted-foreground">Menores de idade: a mensagem vai para os responsáveis. Veja tudo o que foi enviado em “Avisos”.</p>
          </section>

          {conectado && (
            <section className="mt-6">
              <TesteDeEnvio />
            </section>
          )}
        </>
      )}
    </AppShell>
  );
}
