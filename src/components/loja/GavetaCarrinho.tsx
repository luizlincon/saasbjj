import { FotoLoja } from "./FotoLoja";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Loader2, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { isValidCPF, maskCPF, maskPhone, money, onlyDigits } from "@/lib/format";
import { centavos, chaveDoItem, quantidadeNoCarrinho, totalDoCarrinho } from "@/lib/loja";
import { carrinho, useCarrinho } from "@/lib/loja-carrinho";
import { UFS } from "@/lib/youdraw";
import { consultarPedidoLojaFn, cotarFreteLojaFn, criarPedidoLojaFn, vitrineFn } from "@/services/loja.functions";

const ENDERECO_VAZIO = { cep: "", rua: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "" };
const maskCep = (v: string) => onlyDigits(v).slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2");

interface Pix {
  paymentId: string;
  codigo: string;
  total: number;
  pixQrCode: string | null;
  pixCopyPaste: string | null;
  invoiceUrl: string | null;
}

const urlImagem = (id: string | null) => (id ? `/api/public/loja-imagem/${id}` : null);

/** Carrinho, dados do comprador e PIX, tudo na mesma gaveta. A retirada é na academia. */
export function GavetaCarrinho({ aberta, aoMudar }: { aberta: boolean; aoMudar: (a: boolean) => void }) {
  const itens = useCarrinho();
  const criar = useServerFn(criarPedidoLojaFn);
  const consultar = useServerFn(consultarPedidoLojaFn);
  const [passo, setPasso] = useState<"carrinho" | "dados" | "pix">("carrinho");
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [consentimento, setConsentimento] = useState(false);
  const [isca, setIsca] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [pix, setPix] = useState<Pix | null>(null);
  const [pago, setPago] = useState(false);
  const [endereco, setEndereco] = useState(ENDERECO_VAZIO);
  const [frete, setFrete] = useState<{ cep: string; valor: number; prazo: number | null } | null>(null);
  const [cotando, setCotando] = useState(false);
  const [erroFrete, setErroFrete] = useState<string | null>(null);
  const [entregaPedido, setEntregaPedido] = useState<"retirada" | "domicilio">("retirada");
  const cotar = useServerFn(cotarFreteLojaFn);
  // Ao abrir a gaveta, o carrinho acerta os preços com os da loja (oferta que começou ou terminou depois que a peça foi adicionada).
  const buscarVitrine = useServerFn(vitrineFn);
  const vitrine = useQuery({ queryKey: ["loja-vitrine"], queryFn: () => buscarVitrine(), enabled: aberta && itens.length > 0, staleTime: 0 });
  useEffect(() => {
    if (!vitrine.data) return;
    carrinho.atualizarPrecos(new Map(vitrine.data.map((p) => [p.id, p.preco])));
  }, [vitrine.data, itens]);
  const subtotal = totalDoCarrinho(itens);
  const temEntrega = itens.some((i) => i.entregaEmCasa);
  const soRetirada = itens.every((i) => !i.entregaEmCasa);
  const cepDigitos = onlyDigits(endereco.cep);
  const freteValido = frete && frete.cep === cepDigitos ? frete : null;
  const total = centavos(subtotal + (temEntrega && freteValido ? freteValido.valor : 0));
  const itensParaServidor = itens.map((i) => ({ produtoId: i.produtoId, tamanho: i.tamanho, quantidade: i.quantidade }));
  const chaveItens = JSON.stringify(itensParaServidor);

  // CEP completo: preenche o endereço (ViaCEP, só o CEP sai do navegador) e calcula o frete no servidor.
  useEffect(() => {
    if (!temEntrega || passo !== "dados" || cepDigitos.length !== 8) return;
    let ativo = true;
    setCotando(true);
    setErroFrete(null);
    fetch(`https://viacep.com.br/ws/${cepDigitos}/json/`)
      .then((r) => r.json())
      .then((d: Record<string, string> & { erro?: boolean }) => {
        if (!ativo || d.erro) return;
        setEndereco((e) => ({ ...e, rua: e.rua || d["logradouro"] || "", bairro: e.bairro || d["bairro"] || "", cidade: d["localidade"] || e.cidade, uf: d["uf"] || e.uf }));
      })
      .catch(() => {
        /* sem ViaCEP: a pessoa digita o endereço */
      });
    cotar({ data: { cep: cepDigitos, itens: JSON.parse(chaveItens) } })
      .then((r) => {
        if (!ativo) return;
        if (r.ok) setFrete({ cep: cepDigitos, valor: r.frete, prazo: r.prazoDias });
        else setErroFrete(r.erro);
      })
      .catch(() => ativo && setErroFrete("Não consegui calcular o frete agora."))
      .finally(() => ativo && setCotando(false));
    return () => {
      ativo = false;
    };
  }, [temEntrega, passo, cepDigitos, chaveItens, cotar]);

  const campo = (k: keyof typeof ENDERECO_VAZIO) => ({
    value: endereco[k],
    onChange: (e: { target: { value: string } }) => setEndereco((s) => ({ ...s, [k]: k === "cep" ? maskCep(e.target.value) : e.target.value })),
  });

  // Depois de gerar o PIX, pergunta ao servidor a cada 4 s se já foi pago.
  useEffect(() => {
    if (passo !== "pix" || !pix || pago) return;
    let ativo = true;
    const t = setInterval(async () => {
      try {
        const r = await consultar({ data: { paymentId: pix.paymentId } });
        if (ativo && r.status === "pago") {
          setPago(true);
          carrinho.limpar();
        }
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    }, 4000);
    return () => {
      ativo = false;
      clearInterval(t);
    };
  }, [passo, pix, pago, consultar]);

  const fechar = (a: boolean) => {
    aoMudar(a);
    if (!a && pago) {
      setPix(null);
      setPago(false);
      setPasso("carrinho");
    }
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (nome.trim().split(/\s+/).length < 2) return void toast.error("Informe nome e sobrenome.");
    if (!isValidCPF(cpf)) return void toast.error("CPF inválido.");
    if (onlyDigits(telefone).length < 10) return void toast.error("Informe um WhatsApp com DDD.");
    if (temEntrega) {
      if (cepDigitos.length !== 8) return void toast.error("Informe o CEP de entrega.");
      if (!endereco.rua.trim() || !endereco.numero.trim() || !endereco.bairro.trim() || !endereco.cidade.trim() || !endereco.uf) return void toast.error("Complete o endereço de entrega.");
      if (!freteValido) return void toast.error(erroFrete ?? "Aguarde o cálculo do frete.");
    }
    if (!consentimento) return void toast.error(soRetirada ? "Confirme que a retirada é na academia." : "Confirme os dados de entrega.");
    setEnviando(true);
    try {
      const r = await criar({
        data: {
          nome: nome.trim(),
          cpf: onlyDigits(cpf),
          telefone: onlyDigits(telefone),
          ...(email.trim() ? { email: email.trim() } : {}),
          itens: itensParaServidor,
          ...(temEntrega ? { endereco: { ...endereco, cep: cepDigitos, complemento: endereco.complemento.trim() || null } } : {}),
          consentimento: true,
          ...(isca ? { site: isca } : {}),
        },
      });
      if (!r.ok) return void toast.error(r.erro);
      setEntregaPedido(r.entrega);
      setPix({ paymentId: r.paymentId, codigo: r.codigo, total: r.total, pixQrCode: r.pixQrCode, pixCopyPaste: r.pixCopyPaste, invoiceUrl: r.invoiceUrl });
      setPasso("pix");
    } catch {
      toast.error("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Sheet open={aberta} onOpenChange={fechar}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border/30 p-6 text-left">
          <SheetTitle className="font-display text-2xl tracking-wide">{passo === "pix" ? (pago ? "Pedido pago" : "Pague com PIX") : passo === "dados" ? "Seus dados" : `Carrinho (${quantidadeNoCarrinho(itens)})`}</SheetTitle>
          <SheetDescription>{soRetirada ? "Retirada na academia · pagamento por PIX." : "Entrega em casa · pagamento por PIX."}</SheetDescription>
        </SheetHeader>

        {passo === "carrinho" &&
          (itens.length === 0 ? (
            <p className="p-6 text-muted-foreground">Seu carrinho está vazio.</p>
          ) : (
            <div className="flex flex-1 flex-col">
              <ul className="flex-1 divide-y divide-border/30 px-6">
                {itens.map((i) => {
                  const chave = chaveDoItem(i);
                  const img = urlImagem(i.imagemId);
                  return (
                    <li key={chave} className="flex gap-4 py-5">
                      <div className="h-24 w-20 shrink-0 overflow-hidden border border-border bg-background">{img && <FotoLoja src={img} alt="" className="h-full w-full object-cover mix-blend-multiply [filter:brightness(1.03)]" />}</div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium uppercase tracking-wider">{i.nome}</p>
                        {i.tamanho && <p className="mt-1 text-xs text-muted-foreground">Tamanho {i.tamanho}</p>}
                        <p className="mt-1 text-sm">{money(i.preco)}</p>
                        <div className="mt-3 flex items-center gap-3">
                          <div className="flex items-center border border-border/40">
                            <button type="button" aria-label="Diminuir" className="flex h-9 w-9 items-center justify-center hover:bg-surface" onClick={() => carrinho.quantidade(chave, i.quantidade - 1)}>
                              {i.quantidade === 1 ? <Trash2 className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
                            </button>
                            <span className="w-8 text-center text-sm" aria-live="polite">{i.quantidade}</span>
                            <button type="button" aria-label="Aumentar" className="flex h-9 w-9 items-center justify-center hover:bg-surface" onClick={() => carrinho.quantidade(chave, i.quantidade + 1)}>
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="border-t border-border/30 p-6">
                <div className="mb-4 flex items-center justify-between text-lg">
                  <span className="uppercase tracking-widest text-sm text-muted-foreground">Total</span>
                  <span className="font-display text-2xl">{money(total)}</span>
                </div>
                <Button className="h-12 w-full rounded-none font-bold uppercase tracking-widest" onClick={() => setPasso("dados")}>
                  Finalizar compra
                </Button>
              </div>
            </div>
          ))}

        {passo === "dados" && (
          <form onSubmit={enviar} className="flex flex-1 flex-col gap-4 p-6">
            <div>
              <Label htmlFor="lj-nome">Nome completo</Label>
              <Input id="lj-nome" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required />
            </div>
            <div>
              <Label htmlFor="lj-cpf">CPF</Label>
              <Input id="lj-cpf" inputMode="numeric" value={cpf} onChange={(e) => setCpf(maskCPF(e.target.value))} placeholder="000.000.000-00" required />
              <p className="mt-1 text-xs text-muted-foreground">Exigido para gerar o PIX.</p>
            </div>
            <div>
              <Label htmlFor="lj-tel">WhatsApp</Label>
              <Input id="lj-tel" type="tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(maskPhone(e.target.value))} placeholder="(61) 99999-9999" autoComplete="tel" required />
            </div>
            <div>
              <Label htmlFor="lj-email">E-mail (opcional)</Label>
              <Input id="lj-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </div>
            {/* Campo-isca: pessoas não veem, robôs preenchem. */}
            <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                Site
                <input tabIndex={-1} autoComplete="off" value={isca} onChange={(e) => setIsca(e.target.value)} />
              </label>
            </div>
            {temEntrega && (
              <fieldset className="flex flex-col gap-4 border-t border-border/30 pt-4">
                <legend className="mb-2 text-sm font-medium uppercase tracking-widest">Endereço de entrega</legend>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="lj-cep">CEP</Label>
                    <Input id="lj-cep" inputMode="numeric" placeholder="00000-000" autoComplete="postal-code" {...campo("cep")} required />
                  </div>
                  <div>
                    <Label htmlFor="lj-uf">UF</Label>
                    <select id="lj-uf" className="h-10 w-full border border-input bg-background px-3 text-sm" value={endereco.uf} onChange={(e) => setEndereco((s) => ({ ...s, uf: e.target.value }))} required>
                      <option value="">--</option>
                      {UFS.map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="lj-rua">Rua</Label>
                  <Input id="lj-rua" autoComplete="address-line1" {...campo("rua")} required />
                </div>
                <div className="grid grid-cols-[1fr_2fr] gap-3">
                  <div>
                    <Label htmlFor="lj-num">Número</Label>
                    <Input id="lj-num" {...campo("numero")} placeholder="S/N" required />
                  </div>
                  <div>
                    <Label htmlFor="lj-comp">Complemento</Label>
                    <Input id="lj-comp" autoComplete="address-line2" {...campo("complemento")} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="lj-bairro">Bairro</Label>
                    <Input id="lj-bairro" {...campo("bairro")} required />
                  </div>
                  <div>
                    <Label htmlFor="lj-cidade">Cidade</Label>
                    <Input id="lj-cidade" autoComplete="address-level2" {...campo("cidade")} required />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {cotando
                    ? "Calculando o frete…"
                    : erroFrete
                      ? erroFrete
                      : freteValido
                        ? `Frete ${money(freteValido.valor)}${freteValido.prazo ? ` · chega em até ${freteValido.prazo} dias úteis depois da produção` : ""}`
                        : "Informe o CEP para calcular o frete."}
                </p>
              </fieldset>
            )}
            <label className="flex cursor-pointer items-start gap-3 text-sm text-muted-foreground">
              <Checkbox checked={consentimento} onCheckedChange={(v) => setConsentimento(v === true)} className="mt-0.5" />
              <span>
                {soRetirada
                  ? "Entendo que a retirada é na academia (St. Tradicional, Q 75 · Planaltina) e que não há entrega."
                  : temEntrega && itens.some((i) => !i.entregaEmCasa)
                    ? "Confirmo o endereço de entrega. Os itens sem entrega em casa são retirados na academia (St. Tradicional, Q 75 · Planaltina)."
                    : "Confirmo o endereço de entrega. A peça é produzida sob encomenda para mim."}
              </span>
            </label>
            <div className="mt-auto flex flex-col gap-1 border-t border-border/30 pt-4">
              {temEntrega && (
                <>
                  <div className="flex justify-between text-sm text-muted-foreground"><span>Produtos</span><span>{money(subtotal)}</span></div>
                  <div className="flex justify-between text-sm text-muted-foreground"><span>Frete</span><span>{freteValido ? money(freteValido.valor) : "—"}</span></div>
                </>
              )}
              <div className="flex items-center justify-between">
                <span className="text-sm uppercase tracking-widest text-muted-foreground">Total</span>
                <span className="font-display text-2xl">{money(total)}</span>
              </div>
            </div>
            <div className="flex gap-3">
              <Button type="button" variant="outline" className="h-12 rounded-none" onClick={() => setPasso("carrinho")} disabled={enviando}>
                Voltar
              </Button>
              <Button type="submit" className="h-12 flex-1 rounded-none font-bold uppercase tracking-widest" disabled={enviando}>
                {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Gerar PIX"}
              </Button>
            </div>
          </form>
        )}

        {passo === "pix" && pix && (
          <div className="flex flex-1 flex-col items-center gap-5 p-6 text-center">
            {pago ? (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-accent-foreground"><Check className="h-8 w-8" /></div>
                <p className="font-display text-2xl">Pagamento confirmado!</p>
                <p className="text-muted-foreground">
                  Seu pedido <strong className="text-foreground">{pix.codigo}</strong> está pago.{" "}
                  {entregaPedido === "domicilio"
                    ? "Agora ele entra em produção e segue para o endereço informado. Avisamos pelo WhatsApp quando for enviado."
                    : "Retire na academia informando o seu nome ou esse código."}
                </p>
                <Button className="h-12 w-full rounded-none" onClick={() => fechar(false)}>Fechar</Button>
              </>
            ) : (
              <>
                <p className="text-muted-foreground">Pedido <strong className="text-foreground">{pix.codigo}</strong> · <strong className="text-foreground">{money(pix.total)}</strong></p>
                {pix.pixQrCode ? (
                  <img src={`data:image/png;base64,${pix.pixQrCode}`} alt="QR Code PIX" className="h-56 w-56 bg-white p-2" />
                ) : (
                  <p className="text-sm text-muted-foreground">QR Code indisponível. Use o copia e cola ou o link abaixo.</p>
                )}
                {pix.pixCopyPaste && (
                  <div className="w-full">
                    <Input readOnly value={pix.pixCopyPaste} className="font-mono text-[10px]" aria-label="PIX copia e cola" />
                    <Button type="button" variant="outline" className="mt-2 w-full rounded-none" onClick={() => navigator.clipboard.writeText(pix.pixCopyPaste ?? "").then(() => toast.success("Código copiado."), () => toast.error("Não consegui copiar."))}>
                      <Copy className="mr-2 h-4 w-4" /> Copiar código PIX
                    </Button>
                  </div>
                )}
                {pix.invoiceUrl && (
                  <a href={pix.invoiceUrl} target="_blank" rel="noreferrer" className="text-sm underline underline-offset-4 text-muted-foreground hover:text-foreground">Abrir fatura</a>
                )}
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Aguardando o pagamento…</p>
              </>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
