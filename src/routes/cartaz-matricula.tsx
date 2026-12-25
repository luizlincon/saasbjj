import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Printer } from "lucide-react";
import { MarcaAcademia } from "@/components/brand/MarcaAcademia";
import { Button } from "@/components/ui/button";
import { urlDaMatricula } from "@/lib/matricula-confirmada";
import { academiaAtualFn } from "@/services/academia.functions";

/**
 * Cartaz para imprimir e colar na academia: o QR leva ao autocadastro (`/matricula`). Não tem nada sigiloso (só o
 * endereço público do cadastro), por isso a página é aberta e não usa o menu do sistema.
 */
export const Route = createFileRoute("/cartaz-matricula")({
  loader: async () => ({ academia: await academiaAtualFn().catch(() => null) }),
  head: ({ loaderData }) => ({
    meta: [
      { title: `Cartaz de matrícula — ${loaderData?.academia?.nome ?? "FlowFight Academy"}` },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CartazMatricula,
});

function CartazMatricula() {
  const { academia: marca } = Route.useLoaderData();
  const [url, setUrl] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    // O QR leva a academia no endereço (`?a=<slug>`): o cadastro público precisa saber de qual academia é.
    const endereco = urlDaMatricula(window.location.origin, marca?.slug);
    setUrl(endereco);
    void QRCode.toDataURL(endereco, { width: 720, margin: 2, errorCorrectionLevel: "M" })
      .then(setQr)
      .catch((erro: unknown) => console.error("[cartaz] falha ao gerar o QR:", erro));
  }, [marca?.slug]);

  return (
    <div className="min-h-dvh bg-background px-6 py-10 text-foreground">
      <div className="mx-auto max-w-xl space-y-8 text-center">
        <MarcaAcademia marca={marca} />

        <div className="space-y-3">
          <h1 className="font-display text-fluid-3xl leading-none">MATRICULE-SE AGORA</h1>
          <p className="text-lg text-muted-foreground">
            Aponte a câmera do celular, faça o cadastro e pague na hora. Você sai da aula já
            matriculado.
          </p>
        </div>

        <div className="mx-auto aspect-square w-full max-w-sm rounded-lg border border-border bg-white p-3">
          {qr ? (
            <img src={qr} alt="QR code para a matrícula" className="h-full w-full object-contain" />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Gerando QR…
            </div>
          )}
        </div>

        {url && <p className="break-all font-mono text-sm text-muted-foreground">{url}</p>}

        <div className="flex flex-wrap justify-center gap-3 print:hidden">
          <Button onClick={() => window.print()} disabled={!qr}>
            <Printer className="mr-2 h-4 w-4" /> Imprimir cartaz
          </Button>
          <Button asChild variant="outline">
            <Link to="/painel">Voltar ao painel</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
