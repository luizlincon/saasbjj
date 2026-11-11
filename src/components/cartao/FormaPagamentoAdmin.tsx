import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormularioCartao, CARTAO_VAZIO } from "@/components/cartao/FormularioCartao";
import { validarCartao, ROTULO_BANDEIRA, type Bandeira, type DadosCartao } from "@/lib/cartao";
import { dateBR, money } from "@/lib/format";
import { ROTULO_PIX_AUTOMATICO, type SituacaoPixAutomatico } from "@/lib/pix-automatico";
import { formasDoAlunoAdminFn, iniciarPixAutomaticoFn, mudarParaPixFn, trocarCartaoFn } from "@/services/cartao.functions";

const rotuloBandeira = (b: string | null) => (b && b in ROTULO_BANDEIRA ? ROTULO_BANDEIRA[b as Bandeira] : "Cartão");

type Acao = { tipo: "pix" | "cartao" | "pix_automatico"; matriculaId: string } | null;
type QrCode = { payload: string | null; encodedImage: string | null; valor: number; vencimento: string };

/**
 * Ficha do aluno (administração): troca a forma de pagamento da matrícula entre PIX, cartão e PIX Automático. A troca vale no
 * sistema e no Asaas: parcelas futuras já criadas são reprogramadas na forma nova; vencidas e pagas não mudam.
 */
export function FormaPagamentoAdmin({ studentId }: { studentId: string }) {
  const qc = useQueryClient();
  const listar = useServerFn(formasDoAlunoAdminFn);
  const paraPix = useServerFn(mudarParaPixFn);
  const paraCartao = useServerFn(trocarCartaoFn);
  const paraPixAutomatico = useServerFn(iniciarPixAutomaticoFn);
  const [acao, setAcao] = useState<Acao>(null);
  const [form, setForm] = useState<DadosCartao>(CARTAO_VAZIO);
  const [qr, setQr] = useState<QrCode | null>(null);

  const { data } = useQuery({ queryKey: ["formas-aluno-admin", studentId], queryFn: () => listar({ data: { studentId } }) });
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ["formas-aluno-admin", studentId] });
    qc.invalidateQueries({ queryKey: ["student", studentId] });
  };
  const fechar = () => {
    setAcao(null);
    setForm(CARTAO_VAZIO); // o número não fica na memória da tela
  };

  const confirmar = useMutation({
    mutationFn: async () => {
      if (!acao) throw new Error("Nada a fazer.");
      if (acao.tipo === "pix") {
        await paraPix({ data: { matriculaId: acao.matriculaId } });
        return { texto: "Forma de pagamento alterada para PIX.", qr: null };
      }
      if (acao.tipo === "cartao") {
        const v = validarCartao(form);
        if (!v.ok) throw new Error(v.erro);
        const r = await paraCartao({ data: { matriculaId: acao.matriculaId, cartao: v.cartao, cobrarEmAberto: false } });
        return { texto: `Cartão ${r.last4 ? `final ${r.last4} ` : ""}guardado. As próximas mensalidades saem nele.`, qr: null };
      }
      const r = await paraPixAutomatico({ data: { matriculaId: acao.matriculaId } });
      return { texto: "QR Code gerado. Envie ao cliente para pagar e autorizar.", qr: r };
    },
    onSuccess: (r) => {
      fechar();
      refrescar();
      toast.success(r.texto);
      if (r.qr) setQr(r.qr);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!data?.length) return null;
  const item = data.find((m) => m.matriculaId === acao?.matriculaId) ?? null;

  return (
    <section aria-label="Forma de pagamento" className="rounded-lg border border-border bg-card">
      <header className="flex items-center gap-2 border-b border-border px-5 py-3">
        <CreditCard className="h-4 w-4 text-primary" aria-hidden />
        <h2 className="font-display text-lg">Forma de pagamento</h2>
      </header>
      <ul className="divide-y divide-border">
        {data.map((m) => (
          <li key={m.matriculaId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {m.forma === "cartao" && (m.cartao ? `${rotuloBandeira(m.cartao.brand)}${m.cartao.last4 ? ` final ${m.cartao.last4}` : ""}` : "Cartão (sem cartão guardado)")}
                {m.forma === "pix" && "PIX (QR Code todo mês)"}
                {m.forma === "pix_automatico" && `PIX Automático · ${ROTULO_PIX_AUTOMATICO[m.pixAutomatico as SituacaoPixAutomatico] ?? m.pixAutomatico}`}
              </p>
              <p className="text-muted-foreground">
                {money(m.valorMensal)}/mês
                {m.cartao?.status === "recusado" && ` · último débito recusado${m.cartao.motivo ? `: ${m.cartao.motivo}` : ""}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {m.forma !== "pix" && (
                <Button size="sm" variant="outline" onClick={() => setAcao({ tipo: "pix", matriculaId: m.matriculaId })}>Mudar para PIX</Button>
              )}
              <Button size="sm" variant="outline" onClick={() => { setForm(CARTAO_VAZIO); setAcao({ tipo: "cartao", matriculaId: m.matriculaId }); }}>
                {m.forma === "cartao" ? "Trocar cartão" : "Mudar para cartão"}
              </Button>
              {m.pixAutomatico !== "ativa" && (
                <Button size="sm" variant="outline" onClick={() => setAcao({ tipo: "pix_automatico", matriculaId: m.matriculaId })}>
                  {m.pixAutomatico === "aguardando" ? "Gerar novo QR do PIX Automático" : "Mudar para PIX Automático"}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={!!acao} onOpenChange={(o) => { if (!o && !confirmar.isPending) fechar(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {acao?.tipo === "pix" && "Mudar para PIX"}
              {acao?.tipo === "cartao" && "Cartão de crédito"}
              {acao?.tipo === "pix_automatico" && "Mudar para PIX Automático"}
            </DialogTitle>
            <DialogDescription>
              {acao?.tipo === "pix" && "O cartão guardado ou o débito do PIX Automático é cancelado (também no Asaas). As mensalidades voltam a sair com QR Code todo mês."}
              {acao?.tipo === "cartao" &&
                "Digite o cartão do cliente. Ele passa a ser cobrado no dia de cada vencimento, sozinho. As parcelas futuras que já existiam como PIX são reprogramadas para o cartão; nada é cobrado adiantado e o que já venceu continua em aberto."}
              {acao?.tipo === "pix_automatico" &&
                "O sistema gera um QR Code. O cliente paga a próxima mensalidade em aberto por ele e, no mesmo passo, autoriza os débitos mensais no app do banco. Se ele não pagar em 24 h, nada muda: a mensalidade continua com o PIX comum."}
            </DialogDescription>
          </DialogHeader>
          {acao?.tipo === "cartao" && (
            <FormularioCartao valor={form} onChange={setForm} {...(item ? { valorMensal: money(item.valorMensal) } : {})} desabilitado={confirmar.isPending} />
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={fechar} disabled={confirmar.isPending}>Cancelar</Button>
            <Button onClick={() => confirmar.mutate()} disabled={confirmar.isPending}>
              {confirmar.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Alterando...</> : acao?.tipo === "pix_automatico" ? "Gerar QR Code" : "Confirmar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!qr} onOpenChange={(o) => { if (!o) setQr(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>QR Code do PIX Automático</DialogTitle>
            <DialogDescription>
              {qr && `Paga a mensalidade de ${dateBR(qr.vencimento)} (${money(qr.valor)}) e autoriza os débitos seguintes. Vale 24 horas. Envie o código ao cliente.`}
            </DialogDescription>
          </DialogHeader>
          {qr?.encodedImage && <img src={`data:image/png;base64,${qr.encodedImage}`} alt="QR Code do PIX Automático" className="mx-auto h-56 w-56 rounded bg-white p-2" />}
          {qr?.payload && (
            <Button
              variant="outline"
              onClick={() => navigator.clipboard.writeText(qr.payload!).then(() => toast.success("Código copiado!"), () => toast.error("Não consegui copiar."))}
            >
              <Copy className="mr-2 h-4 w-4" />Copiar código (copia e cola)
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
