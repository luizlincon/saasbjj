import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { brtParts } from "@/lib/brt";
import { dateBR, money } from "@/lib/format";
import { receivePaymentManually } from "@/services/admin-payments.functions";

export interface CobrancaParaBaixa {
  id: string;
  amount: number | string;
  due_date: string;
  description?: string | null;
  /** Nome do aluno, quando a tela não é a do próprio aluno. */
  aluno?: string | null;
}

const FORMAS = [
  { value: "pix", label: "PIX (direto, fora do Asaas)" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "debito", label: "Cartão de débito" },
  { value: "cartao_credito", label: "Cartão de crédito" },
  { value: "transferencia", label: "Transferência bancária" },
] as const;

/**
 * Dar baixa numa cobrança. É o MESMO diálogo no Financeiro e na ficha do aluno: a forma escolhida vale só para
 * aquela cobrança (aquele mês); a forma de pagamento da matrícula não muda.
 */
export function BaixaManualDialog({
  cobranca,
  onClose,
  chavesParaAtualizar = [],
}: {
  cobranca: CobrancaParaBaixa | null;
  onClose: () => void;
  /** Consultas do react-query que precisam recarregar depois da baixa (prefixo da chave). */
  chavesParaAtualizar?: string[];
}) {
  const qc = useQueryClient();
  const baixar = useServerFn(receivePaymentManually);
  const [forma, setForma] = useState<string>("pix");
  const [pagoEm, setPagoEm] = useState("");
  const [enviando, setEnviando] = useState(false);
  const hoje = brtParts(new Date()).todayISO;

  useEffect(() => {
    if (cobranca) {
      setForma("pix");
      setPagoEm(hoje);
    }
  }, [cobranca, hoje]);

  const confirmar = async () => {
    if (!cobranca) return;
    setEnviando(true);
    try {
      await baixar({ data: { chargeId: cobranca.id, paymentMethod: forma as never, paidOn: pagoEm || hoje } });
      toast.success("Recebimento registrado. Cobrança marcada como paga.");
      for (const k of ["charges", "student", ...chavesParaAtualizar]) {
        void qc.invalidateQueries({ queryKey: [k] });
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao registrar recebimento.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={!!cobranca} onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Dar baixa manual</DialogTitle>
          <DialogDescription>
            Use quando o pagamento entrou fora do cartão recorrente (ex.: foi recusado e o cliente pagou por PIX). A
            cobrança deste mês fica como recebida e o Asaas para de cobrá-la.
          </DialogDescription>
        </DialogHeader>
        {cobranca && (
          <div className="grid gap-3 py-2 text-sm">
            {cobranca.aluno && <Linha rotulo="Aluno" valor={cobranca.aluno} />}
            <Linha rotulo="Cobrança" valor={cobranca.description ?? "Mensalidade"} />
            <Linha rotulo="Valor" valor={money(cobranca.amount)} forte />
            <Linha rotulo="Vencimento" valor={dateBR(cobranca.due_date)} />
            <div className="grid grid-cols-[110px_1fr] items-center gap-3">
              <span className="text-muted-foreground">Forma</span>
              <Select value={forma} onValueChange={setForma}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FORMAS.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-[110px_1fr] items-center gap-3">
              <span className="text-muted-foreground">Recebido em</span>
              <Input type="date" value={pagoEm} max={hoje} onChange={(e) => setPagoEm(e.target.value)} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={enviando}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={enviando}>
            {enviando ? "Registrando..." : "Confirmar recebimento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Linha({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className="grid grid-cols-[110px_1fr] items-center gap-3">
      <span className="text-muted-foreground">{rotulo}</span>
      <span className={forte ? "font-semibold" : ""}>{valor}</span>
    </div>
  );
}
