import { brtParts } from "@/lib/brt";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { money, dateBR } from "@/lib/format";
import {
  PADRAO_DESISTENCIA,
  PADRAO_KIMONO,
  gerarRegulamento,
  ROTULO_SITUACAO_GRUPO,
  calcularPlano,
  dataEncerramento,
  proximasSituacoes,
  sugerirCodigo,
  type SituacaoGrupo,
} from "@/lib/consorcio/regras";

export interface GrupoLinha {
  id: string;
  code: string;
  name: string;
  product_name: string;
  product_amount: number;
  admin_fee_pct: number;
  admin_fee_amount: number;
  total_amount: number;
  max_members: number | null;
  installments_count: number;
  installment_amount: number;
  due_day: number;
  start_date: string;
  end_date: string | null;
  unit: string;
  status: SituacaoGrupo;
  rules_notes: string | null;
  cancel_free_days: number;
  cancel_retention_pct: number;
}

const num = (s: string) => Number(s.trim().replace(",", "."));
const hoje = () => brtParts(new Date()).todayISO;

/** Criar grupo (sem `grupo`) ou editar. Valores e prazo travam quando já existe participante (as parcelas já foram geradas). */
export function GrupoDialog({
  aberto,
  onFechar,
  grupo,
  participantes,
  proximaSequencia,
}: {
  aberto: boolean;
  onFechar: () => void;
  grupo: GrupoLinha | null;
  /** Participantes já no grupo: com algum, as regras financeiras não mudam mais. */
  participantes: number;
  proximaSequencia: number;
}) {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [codigo, setCodigo] = useState("");
  const [produto, setProduto] = useState("");
  const [valor, setValor] = useState("");
  const [taxa, setTaxa] = useState("");
  const [vagas, setVagas] = useState("");
  const [ilimitado, setIlimitado] = useState(true);
  const [parcelas, setParcelas] = useState("");
  const [dia, setDia] = useState("");
  const [inicio, setInicio] = useState("");
  const [unidade, setUnidade] = useState("");
  const [regras, setRegras] = useState("");
  const [diasLivres, setDiasLivres] = useState("");
  const [retencao, setRetencao] = useState("");
  const [situacao, setSituacao] = useState<SituacaoGrupo>("em_formacao");
  const [salvando, setSalvando] = useState(false);

  const travado = !!grupo && participantes > 0;

  useEffect(() => {
    if (!aberto) return;
    setNome(grupo?.name ?? "");
    setCodigo(grupo?.code ?? "");
    setProduto(grupo?.product_name ?? "Kimono Progressive");
    setValor(String(grupo?.product_amount ?? PADRAO_KIMONO.valorProduto).replace(".", ","));
    setTaxa(String(grupo?.admin_fee_pct ?? PADRAO_KIMONO.taxaPct).replace(".", ","));
    setIlimitado(grupo ? grupo.max_members === null : true);
    setVagas(String(grupo?.max_members ?? 10));
    setParcelas(String(grupo?.installments_count ?? PADRAO_KIMONO.parcelas));
    setDia(String(grupo?.due_day ?? 10));
    setInicio(grupo?.start_date ?? hoje());
    setUnidade(grupo?.unit ?? "Matriz");
    setRegras(grupo?.rules_notes ?? "");
    setDiasLivres(String(grupo?.cancel_free_days ?? PADRAO_DESISTENCIA.diasSemCusto));
    setRetencao(String(grupo?.cancel_retention_pct ?? PADRAO_DESISTENCIA.retencaoPct).replace(".", ","));
    setSituacao(grupo?.status ?? "em_formacao");
  }, [aberto, grupo]);

  const plano = useMemo(() => {
    try {
      return { ok: calcularPlano(num(valor), num(taxa), Number(parcelas)) };
    } catch (e) {
      return { erro: e instanceof Error ? e.message : "Dados inválidos." };
    }
  }, [valor, taxa, parcelas]);

  const montarRegulamento = () => {
    if (!plano.ok) return void toast.error(plano.erro);
    setRegras(
      gerarRegulamento({
        nome: nome.trim() || "Grupo",
        produto: produto.trim() || "Kimono Progressive",
        valorProduto: plano.ok.valorProduto,
        taxaPct: plano.ok.taxaPct,
        valorTaxa: plano.ok.valorTaxa,
        valorTotal: plano.ok.valorTotal,
        parcelas: plano.ok.parcelas,
        valorParcela: plano.ok.valores[0]!,
        diasSemCusto: Number(diasLivres) || 0,
        retencaoPct: num(retencao) || 0,
      }),
    );
  };

  const opcoesSituacao = grupo ? [grupo.status, ...proximasSituacoes(grupo.status)] : (["em_formacao"] as SituacaoGrupo[]);

  const salvar = async () => {
    if (nome.trim().length < 3) return void toast.error("Dê um nome ao grupo (mínimo 3 letras).");
    if (!plano.ok) return void toast.error(plano.erro);
    const nVagas = ilimitado ? null : Number(vagas);
    if (nVagas !== null) {
      if (!Number.isInteger(nVagas) || nVagas < 1 || nVagas > 500) return void toast.error("Vagas: de 1 a 500, ou marque ilimitado.");
      if (grupo && nVagas < participantes) return void toast.error(`O grupo já tem ${participantes} cota(s) ativa(s); as vagas não podem ser menos.`);
    }
    const nDia = Number(dia);
    if (!Number.isInteger(nDia) || nDia < 1 || nDia > 31) return void toast.error("Dia de vencimento: de 1 a 31.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return void toast.error("Informe a data de início.");

    const nLivres = Number(diasLivres);
    const nRetencao = num(retencao);
    if (!Number.isInteger(nLivres) || nLivres < 0 || nLivres > 90) return void toast.error("Prazo sem custo: de 0 a 90 dias.");
    if (!Number.isFinite(nRetencao) || nRetencao < 0 || nRetencao > 100) return void toast.error("Retenção: de 0% a 100%.");

    const p = plano.ok;
    setSalvando(true);
    try {
      const dados = {
        name: nome.trim(),
        product_name: produto.trim() || "Kimono Progressive",
        max_members: nVagas,
        unit: unidade.trim() || "Matriz",
        rules_notes: regras.trim() || null,
        status: situacao,
        // Financeiro: só muda enquanto o grupo está vazio.
        ...(travado
          ? {}
          : {
              product_amount: p.valorProduto,
              admin_fee_pct: p.taxaPct,
              admin_fee_amount: p.valorTaxa,
              total_amount: p.valorTotal,
              installments_count: p.parcelas,
              installment_amount: p.valores[0]!,
              due_day: nDia,
              start_date: inicio,
              end_date: dataEncerramento(inicio, nDia, p.parcelas),
              cancel_free_days: nLivres,
              cancel_retention_pct: nRetencao,
            }),
      };
      if (grupo) {
        const { error } = await supabase.from("consortium_groups").update(dados).eq("id", grupo.id);
        if (error) throw error;
      } else {
        const cod = (codigo.trim() || sugerirCodigo(produto, new Date().getFullYear(), proximaSequencia)).toUpperCase();
        const { error } = await supabase.from("consortium_groups").insert({
          code: cod,
          ...dados,
          product_amount: p.valorProduto,
          admin_fee_amount: p.valorTaxa,
          total_amount: p.valorTotal,
          installment_amount: p.valores[0]!,
          start_date: inicio,
          cancel_free_days: nLivres,
          cancel_retention_pct: nRetencao,
        });
        if (error) throw error;
      }
      toast.success(grupo ? "Grupo atualizado." : "Grupo criado.");
      void qc.invalidateQueries({ queryKey: ["consorcio-grupos"] });
      onFechar();
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message;
      toast.error(msg?.includes("consortium_groups_code_key") ? "Já existe um grupo com esse código." : (msg ?? "Não foi possível salvar o grupo."));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>{grupo ? "Editar grupo" : "Novo grupo"}</DialogTitle>
          <DialogDescription>
            {travado
              ? "Este grupo já tem participantes: valor, taxa, prazo e vencimento não mudam mais (as parcelas já foram geradas)."
              : "O valor da parcela é calculado sozinho: (produto + taxa) dividido pelo prazo."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <label className="grid gap-1.5">
              <span className="font-medium">Nome do grupo</span>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Kimono · Turma 1" />
            </label>
            <label className="grid gap-1.5">
              <span className="font-medium">Código</span>
              <Input
                value={codigo}
                disabled={!!grupo}
                onChange={(e) => setCodigo(e.target.value)}
                placeholder={sugerirCodigo(produto, new Date().getFullYear(), proximaSequencia)}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5">
              <span className="font-medium">Produto</span>
              <Input value={produto} onChange={(e) => setProduto(e.target.value)} />
            </label>
            <label className="grid gap-1.5">
              <span className="font-medium">Unidade</span>
              <Input value={unidade} onChange={(e) => setUnidade(e.target.value)} />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1.5">
              <span className="font-medium">Valor do produto (R$)</span>
              <Input inputMode="decimal" disabled={travado} value={valor} onChange={(e) => setValor(e.target.value)} />
            </label>
            <label className="grid gap-1.5">
              <span className="font-medium">Taxa adm. (%)</span>
              <Input inputMode="decimal" disabled={travado} value={taxa} onChange={(e) => setTaxa(e.target.value)} />
            </label>
            <label className="grid gap-1.5">
              <span className="font-medium">Prazo (parcelas)</span>
              <Input inputMode="numeric" disabled={travado} value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1.5">
              <span className="font-medium">Cotas (vagas)</span>
              <Input
                inputMode="numeric"
                disabled={ilimitado}
                value={ilimitado ? "" : vagas}
                placeholder={ilimitado ? "Ilimitadas" : ""}
                onChange={(e) => setVagas(e.target.value)}
              />
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" checked={ilimitado} onChange={(e) => setIlimitado(e.target.checked)} />
                Ilimitadas
              </label>
            </label>
            <label className="grid gap-1.5">
              <span className="font-medium">Dia do vencimento</span>
              <Input inputMode="numeric" disabled={travado} value={dia} onChange={(e) => setDia(e.target.value)} />
            </label>
            <label className="grid gap-1.5">
              <span className="font-medium">Data de início</span>
              <Input type="date" disabled={travado} value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </label>
          </div>

          <div className="rounded-lg border border-border bg-muted/20 p-3">
            {plano.ok ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-muted-foreground">Taxa</dt>
                  <dd className="num font-semibold">{money(plano.ok.valorTaxa)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Total por participante</dt>
                  <dd className="num font-semibold">{money(plano.ok.valorTotal)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Parcela mensal</dt>
                  <dd className="num font-semibold">{money(plano.ok.valores[0]!)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Encerra em</dt>
                  <dd className="font-semibold">
                    {/^\d{4}-\d{2}-\d{2}$/.test(inicio) && Number(dia) >= 1 && Number(dia) <= 31
                      ? dateBR(dataEncerramento(inicio, Number(dia), plano.ok.parcelas))
                      : "—"}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-destructive">{plano.erro}</p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5">
              <span className="font-medium">Desistência sem custo (dias)</span>
              <Input inputMode="numeric" disabled={travado} value={diasLivres} onChange={(e) => setDiasLivres(e.target.value)} />
            </label>
            <label className="grid gap-1.5">
              <span className="font-medium">Retido depois disso (%)</span>
              <Input inputMode="decimal" disabled={travado} value={retencao} onChange={(e) => setRetencao(e.target.value)} />
            </label>
          </div>

          {grupo && (
            <label className="grid gap-1.5">
              <span className="font-medium">Situação</span>
              <select
                className="h-10 rounded-md border border-border bg-background px-3"
                value={situacao}
                onChange={(e) => setSituacao(e.target.value as SituacaoGrupo)}
              >
                {opcoesSituacao.map((s) => (
                  <option key={s} value={s}>
                    {ROTULO_SITUACAO_GRUPO[s]}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="grid gap-1.5">
            <span className="flex items-center justify-between gap-2">
              <span className="font-medium">Regulamento / observações</span>
              <Button type="button" variant="outline" size="sm" onClick={montarRegulamento}>
                Gerar regulamento-base
              </Button>
            </span>
            <Textarea rows={6} value={regras} onChange={(e) => setRegras(e.target.value)} />
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando || !plano.ok}>
            {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar grupo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
