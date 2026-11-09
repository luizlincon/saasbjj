import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormularioCartao, CARTAO_VAZIO } from "@/components/cartao/FormularioCartao";
import { validarCartao, ROTULO_BANDEIRA, type Bandeira, type DadosCartao } from "@/lib/cartao";
import { formasDePagamentoFn, mudarParaPixFn, trocarCartaoFn } from "@/services/cartao.functions";
import { money } from "@/lib/format";

const rotuloBandeira = (b: string | null) => (b && b in ROTULO_BANDEIRA ? ROTULO_BANDEIRA[b as Bandeira] : "Cartão");

/**
 * Forma de pagamento de cada matrícula que a pessoa paga: troca entre PIX e cartão recorrente quando quiser, cadastra cartão
 * novo depois de uma recusa (mostrando o motivo que o Asaas deu). Quem não é pagador não vê nada: o servidor filtra.
 */
export function CartoesSalvosPainel() {
  const qc = useQueryClient();
  const listar = useServerFn(formasDePagamentoFn);
  const trocar = useServerFn(trocarCartaoFn);
  const paraPix = useServerFn(mudarParaPixFn);
  const [alvo, setAlvo] = useState<string | null>(null);
  const [confirmaPix, setConfirmaPix] = useState<string | null>(null);
  const [form, setForm] = useState<DadosCartao>(CARTAO_VAZIO);
  const [cobrarAgora, setCobrarAgora] = useState(true);

  const { data } = useQuery({ queryKey: ["formas-pagamento"], queryFn: () => listar() });
  const item = data?.find((m) => m.matriculaId === alvo) ?? null;
  const itemPix = data?.find((m) => m.matriculaId === confirmaPix) ?? null;
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ["formas-pagamento"] });
    qc.invalidateQueries({ queryKey: ["my-charges"] });
  };
  const fechar = () => {
    setAlvo(null);
    setForm(CARTAO_VAZIO); // o número não fica na memória da tela
  };

  const salvar = useMutation({
    mutationFn: async () => {
      const v = validarCartao(form);
      if (!v.ok) throw new Error(v.erro);
      return trocar({ data: { matriculaId: alvo!, cartao: v.cartao, cobrarEmAberto: !!item?.emAberto.quantidade && cobrarAgora } });
    },
    onSuccess: (r) => {
      fechar();
      refrescar();
      const falha = r.cobradas.find((c) => !c.ok);
      if (falha) toast.error(`Cartão guardado, mas a cobrança em aberto foi recusada: ${falha.motivo}`);
      else if (r.cobradas.length) toast.success("Cartão guardado e a mensalidade em aberto foi paga.");
      else toast.success(`Cartão ${r.last4 ? `final ${r.last4} ` : ""}guardado. As próximas mensalidades saem nele.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const virarPix = useMutation({
    mutationFn: () => paraPix({ data: { matriculaId: confirmaPix! } }),
    onSuccess: () => {
      setConfirmaPix(null);
      refrescar();
      toast.success("Pronto: as próximas mensalidades saem por PIX. O QR Code aparece nas cobranças em aberto.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!data?.length) return null;

  return (
    <section aria-label="Forma de pagamento" className="mb-6 rounded-lg border border-border bg-card">
      <header className="flex items-center gap-2 border-b border-border px-5 py-3">
        <CreditCard className="h-4 w-4 text-primary" aria-hidden />
        <h2 className="font-display text-lg">Forma de pagamento</h2>
      </header>
      <ul className="divide-y divide-border">
        {data.map((m) => {
          const recusado = m.cartao?.status === "recusado";
          return (
            <li key={m.matriculaId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="font-medium">{m.aluno}</p>
                <p className="text-sm text-muted-foreground">
                  {m.forma === "cartao" &&
                    (m.cartao
                      ? `${rotuloBandeira(m.cartao.brand)}${m.cartao.last4 ? ` final ${m.cartao.last4}` : ""} · ${money(m.valorMensal)} todo mês, automático`
                      : "Cartão sem cartão guardado: as mensalidades chegam como fatura.")}
                  {m.forma === "pix" && `PIX · ${money(m.valorMensal)} todo mês, você paga pelo QR Code`}
                  {m.forma === "pix_automatico" && `PIX Automático · ${money(m.valorMensal)} debitado pelo seu banco`}
                </p>
                {recusado && (
                  <p className="mt-1 text-sm text-destructive" role="alert">
                    O último débito no cartão foi recusado{m.cartao?.motivo ? `: ${m.cartao.motivo}` : ""}. Cadastre outro cartão ou pague por PIX.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {m.forma === "cartao" ? (
                  <>
                    <Button size="sm" variant={recusado || !m.cartao ? "default" : "outline"} onClick={() => { setForm(CARTAO_VAZIO); setCobrarAgora(true); setAlvo(m.matriculaId); }}>
                      {m.cartao && !recusado ? "Trocar cartão" : "Cadastrar novo cartão"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setConfirmaPix(m.matriculaId)}>Pagar por PIX</Button>
                  </>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => { setForm(CARTAO_VAZIO); setCobrarAgora(false); setAlvo(m.matriculaId); }}>
                    Pagar no cartão (automático)
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <Dialog open={!!alvo} onOpenChange={(o) => { if (!o && !salvar.isPending) fechar(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cartão de {item?.aluno}</DialogTitle>
            <DialogDescription>
              O cartão passa a ser cobrado todo mês, automaticamente.
              {item?.forma === "pix_automatico" && " O débito do PIX Automático no seu banco será cancelado."}
            </DialogDescription>
          </DialogHeader>
          <FormularioCartao valor={form} onChange={setForm} {...(item ? { valorMensal: money(item.valorMensal) } : {})} desabilitado={salvar.isPending} />
          {!!item?.emAberto.quantidade && (
            <label className="flex items-start gap-3 text-sm">
              <Checkbox checked={cobrarAgora} onCheckedChange={(v) => setCobrarAgora(v === true)} className="mt-0.5" />
              <span>
                Pagar agora, neste cartão, a mensalidade em aberto ({item.emAberto.quantidade} · {money(item.emAberto.total)}, com multa e juros se já venceu).
              </span>
            </label>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={fechar} disabled={salvar.isPending}>Cancelar</Button>
            <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
              {salvar.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Guardando...</> : "Guardar cartão"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmaPix} onOpenChange={(o) => { if (!o && !virarPix.isPending) setConfirmaPix(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pagar por PIX</DialogTitle>
            <DialogDescription>
              {itemPix?.aluno}: o cartão guardado deixa de ser cobrado. Todo mês você recebe o PIX (QR Code) para pagar. A multa e os juros por atraso são os mesmos do cartão.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmaPix(null)} disabled={virarPix.isPending}>Voltar</Button>
            <Button onClick={() => virarPix.mutate()} disabled={virarPix.isPending}>
              {virarPix.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Mudando...</> : "Mudar para PIX"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
