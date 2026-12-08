import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { lerNumeroBR } from "@/lib/desconto-matricula";
import { dateBR, money } from "@/lib/format";
import { problemaDoValor, type EscopoValor } from "@/lib/valor-mensalidade";
import { alterarValorMensalidadeFn } from "@/services/valor-mensalidade.functions";

export interface AlvoDoValor {
  enrollmentId: string;
  /** Valor que a matrícula cobra hoje (o das próximas mensalidades). */
  valorDaMatricula: number;
  /** A mensalidade de referência ("a atual"); `null` quando a matrícula não tem nenhuma em aberto. */
  cobranca: { id: string; amount: number | string; due_date: string; description?: string | null } | null;
}

/**
 * Mudar o valor da mensalidade (só super admin; o servidor repete a checagem). Duas etapas: preencher e REVISAR (o resumo diz
 * exatamente o que vai mudar no sistema e no Asaas) antes de confirmar. Duas opções: só esta mensalidade, ou esta e as seguintes.
 */
export function MudarValorDialog({ alvo, onFechar, onFeito }: { alvo: AlvoDoValor | null; onFechar: () => void; onFeito: () => void }) {
  const alterar = useServerFn(alterarValorMensalidadeFn);
  const [texto, setTexto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [escopo, setEscopo] = useState<EscopoValor>("esta_e_futuras");
  const [revisando, setRevisando] = useState(false);

  useEffect(() => {
    if (alvo) {
      setTexto("");
      setMotivo("");
      setEscopo(alvo.cobranca ? "so_esta" : "esta_e_futuras");
      setRevisando(false);
    }
  }, [alvo]);

  const valor = lerNumeroBR(texto);
  const problema = texto.trim() === "" ? "Informe o novo valor." : problemaDoValor(valor);
  const motivoCurto = motivo.trim().length < 5;
  const atual = alvo?.cobranca ? Number(alvo.cobranca.amount) : (alvo?.valorDaMatricula ?? 0);
  const igual = !problema && Math.round(valor * 100) === Math.round(atual * 100) && escopo === "so_esta";

  const confirmar = useMutation({
    mutationFn: () => alterar({ data: { enrollmentId: alvo!.enrollmentId, chargeId: alvo!.cobranca?.id ?? null, novoValor: valor, escopo, motivo: motivo.trim() } }),
    onSuccess: (r) => {
      const partes = [`Valor alterado para ${money(r.valorNovo)}: ${r.alteradas} mensalidade(s) em aberto${r.matriculaAtualizada ? " e as próximas mensalidades da matrícula" : ""}.`];
      if (r.puladas.length) partes.push(`${r.puladas.length} ficaram como estavam (${r.puladas[0]!.motivo}).`);
      if (r.falhas.length) toast.error(`${partes.join(" ")} ATENÇÃO (${r.falhas.length}): ${r.falhas.slice(0, 3).join(" · ")}`, { duration: 15000 });
      else toast.success(partes.join(" "));
      onFechar();
      onFeito();
    },
    onError: (e: Error) => {
      toast.error(e.message, { duration: 12000 });
      setRevisando(false);
    },
  });

  const fechar = () => { if (!confirmar.isPending) onFechar(); };
  const c = alvo?.cobranca ?? null;
  const podeRevisar = !problema && !motivoCurto && !igual;

  return (
    <Dialog open={!!alvo} onOpenChange={(o) => { if (!o) fechar(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Alterar valor da mensalidade</DialogTitle>
          <DialogDescription>
            {c ? `${c.description ?? "Mensalidade"} · vence em ${dateBR(c.due_date)} · ${money(c.amount)}.` : `Valor da matrícula hoje: ${money(alvo?.valorDaMatricula ?? 0)}. Não há mensalidade em aberto.`}{" "}
            O valor novo vale também para o PIX e a fatura que o cliente já recebeu no Asaas.
          </DialogDescription>
        </DialogHeader>

        {!revisando ? (
          <div className="grid gap-3 text-sm">
            <label className="block">
              <span className="mb-1 block font-medium">Novo valor (R$)</span>
              <Input inputMode="decimal" value={texto} onChange={(ev) => setTexto(ev.target.value)} placeholder="Ex.: 150,00" autoFocus disabled={confirmar.isPending} aria-label="Novo valor da mensalidade" />
              {texto.trim() !== "" && problema && <span className="mt-1 block text-xs text-destructive">{problema}</span>}
              {igual && <span className="mt-1 block text-xs text-destructive">Este já é o valor desta mensalidade.</span>}
            </label>

            <fieldset className="space-y-2" disabled={confirmar.isPending}>
              <legend className="mb-1 font-medium">Vale para</legend>
              <label className={`flex items-start gap-3 rounded-md border border-border p-3 ${!c ? "opacity-50" : ""}`}>
                <input type="radio" name="escopo-valor" className="mt-1" disabled={!c} checked={escopo === "so_esta"} onChange={() => setEscopo("so_esta")} />
                <span>
                  <span className="block font-medium">Só esta mensalidade</span>
                  <span className="block text-xs text-muted-foreground">As seguintes continuam no valor de sempre ({money(alvo?.valorDaMatricula ?? 0)}).</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-md border border-border p-3">
                <input type="radio" name="escopo-valor" className="mt-1" checked={escopo === "esta_e_futuras"} onChange={() => setEscopo("esta_e_futuras")} />
                <span>
                  <span className="block font-medium">{c ? "Esta e todas as seguintes" : "Todas as próximas"}</span>
                  <span className="block text-xs text-muted-foreground">
                    O valor da matrícula muda: as mensalidades já criadas e em aberto são atualizadas e as próximas saem no valor novo. Descontos antigos da ficha são zerados (o valor novo é o que será cobrado).
                  </span>
                </span>
              </label>
            </fieldset>

            <label className="block">
              <span className="mb-1 block font-medium">Motivo (obrigatório, fica no histórico)</span>
              <Input value={motivo} maxLength={200} onChange={(ev) => setMotivo(ev.target.value)} placeholder="Ex.: acordo com o responsável, plano familiar" disabled={confirmar.isPending} />
            </label>
          </div>
        ) : (
          <div className="space-y-3 text-sm" role="alert">
            <p>
              Confirme: {c ? <>a mensalidade de <strong>{dateBR(c.due_date)}</strong> passa de <strong>{money(c.amount)}</strong> para <strong>{money(valor)}</strong></> : <>a matrícula passa a cobrar <strong>{money(valor)}</strong></>}
              {escopo === "esta_e_futuras" ? <>, e <strong>todas as seguintes</strong> também (de {money(alvo?.valorDaMatricula ?? 0)} para {money(valor)}).</> : <>. As seguintes <strong>não mudam</strong>.</>}
            </p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              <li>O Asaas é atualizado cobrança por cobrança; o QR Code/copia-e-cola do PIX acompanha o valor novo.</li>
              <li>Mensalidade paga, taxa de matrícula, produtos e PIX único aberto não mudam.</li>
              <li>Matrícula com Pix Automático é recusada (o limite do banco do aluno é o valor antigo).</li>
              <li>Fica registrado: quem alterou, quando, de quanto para quanto e o motivo.</li>
            </ul>
          </div>
        )}

        <DialogFooter>
          {revisando ? (
            <>
              <Button variant="ghost" onClick={() => setRevisando(false)} disabled={confirmar.isPending}>Voltar</Button>
              <Button onClick={() => confirmar.mutate()} disabled={confirmar.isPending}>
                {confirmar.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Alterando...</> : "Confirmar alteração"}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={fechar}>Cancelar</Button>
              <Button onClick={() => setRevisando(true)} disabled={!podeRevisar}>Revisar</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
