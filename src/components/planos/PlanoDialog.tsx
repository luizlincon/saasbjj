import { useEffect, useState } from "react";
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
import { CYCLE_LABEL, type BillingCycle } from "@/lib/checkmat";
import { totalDoCiclo } from "@/lib/reajuste";

export interface PlanoEditavel {
  id: string;
  code: string;
  name: string;
  description: string | null;
  weekly_frequency: number | null;
  unlimited: boolean;
  features: string[];
  active: boolean;
  sort_order: number;
  plan_prices: { id: string; cycle: BillingCycle; months: number; monthly_amount: number; active: boolean }[];
}

const CICLOS: { cycle: BillingCycle; months: number }[] = [
  { cycle: "mensal", months: 1 },
  { cycle: "semestral", months: 6 },
  { cycle: "anual", months: 12 },
];

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Criar plano (sem `plano`) ou editar um existente. Preços mudados aqui valem só para NOVAS matrículas. */
export function PlanoDialog({
  aberto,
  onFechar,
  plano,
  proximaOrdem,
}: {
  aberto: boolean;
  onFechar: () => void;
  plano: PlanoEditavel | null;
  proximaOrdem: number;
}) {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [freq, setFreq] = useState("2");
  const [ilimitado, setIlimitado] = useState(false);
  const [beneficios, setBeneficios] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [precos, setPrecos] = useState<Record<BillingCycle, string>>({ mensal: "", semestral: "", anual: "" });
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setNome(plano?.name ?? "");
    setDescricao(plano?.description ?? "");
    setFreq(String(plano?.weekly_frequency ?? 2));
    setIlimitado(plano?.unlimited ?? false);
    setBeneficios((plano?.features ?? []).join("\n"));
    setAtivo(plano?.active ?? true);
    const mapa: Record<BillingCycle, string> = { mensal: "", semestral: "", anual: "" };
    for (const p of plano?.plan_prices ?? []) mapa[p.cycle] = String(p.monthly_amount).replace(".", ",");
    setPrecos(mapa);
  }, [aberto, plano]);

  const salvar = async () => {
    const nomeLimpo = nome.trim();
    if (nomeLimpo.length < 3) return void toast.error("Dê um nome ao plano (mínimo 3 letras).");
    const frequencia = Number(freq);
    if (!ilimitado && (!Number.isInteger(frequencia) || frequencia < 1 || frequencia > 7)) {
      return void toast.error("A frequência semanal vai de 1 a 7 aulas.");
    }
    const valores = CICLOS.map(({ cycle, months }) => {
      const txt = precos[cycle].trim();
      return { cycle, months, valor: txt === "" ? null : Number(txt.replace(",", ".")) };
    });
    if (valores.some((v) => v.valor !== null && (!Number.isFinite(v.valor) || v.valor <= 0))) {
      return void toast.error("Os valores precisam ser maiores que zero.");
    }
    if (!valores.some((v) => v.valor !== null)) return void toast.error("Informe pelo menos o valor mensal.");

    setSalvando(true);
    try {
      const dados = {
        name: nomeLimpo,
        description: descricao.trim() || null,
        unlimited: ilimitado,
        weekly_frequency: ilimitado ? null : frequencia,
        features: beneficios.split("\n").map((l) => l.trim()).filter(Boolean),
        active: ativo,
      };
      let planId = plano?.id;
      if (plano) {
        const { error } = await supabase.from("plans").update(dados).eq("id", plano.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("plans")
          .insert({ ...dados, code: slug(nomeLimpo) || `plano-${Date.now()}`, sort_order: proximaOrdem })
          .select("id")
          .single();
        if (error) throw error;
        planId = data.id;
      }

      for (const v of valores) {
        const existente = plano?.plan_prices.find((p) => p.cycle === v.cycle);
        if (v.valor === null) {
          // Ciclo esvaziado: some das opções de matrícula, sem apagar o histórico.
          if (existente) await supabase.from("plan_prices").update({ active: false }).eq("id", existente.id);
          continue;
        }
        const linha = {
          monthly_amount: v.valor,
          total_amount: totalDoCiclo(v.valor, v.months),
          active: true,
        };
        const { error } = existente
          ? await supabase.from("plan_prices").update(linha).eq("id", existente.id)
          : await supabase
              .from("plan_prices")
              .insert({ plan_id: planId as string, cycle: v.cycle, months: v.months, ...linha });
        if (error) throw error;
      }

      toast.success(plano ? "Plano atualizado." : "Plano criado.");
      void qc.invalidateQueries({ queryKey: ["plans-admin"] });
      onFechar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o plano.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{plano ? "Editar plano" : "Novo plano"}</DialogTitle>
          <DialogDescription>
            {plano
              ? "Mudar o preço aqui vale para novas matrículas. Para reajustar quem já está matriculado, use “Reajustar valores”."
              : "Cadastre o plano e o valor mensal de cada ciclo."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 text-sm">
          <label className="grid gap-1.5">
            <span className="font-medium">Nome</span>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="FlowFight Guerreiro" />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Descrição</span>
            <Textarea rows={2} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          </label>
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
            <label className="grid gap-1.5">
              <span className="font-medium">Aulas por semana</span>
              <Input
                type="number"
                min={1}
                max={7}
                disabled={ilimitado}
                value={ilimitado ? "" : freq}
                onChange={(e) => setFreq(e.target.value)}
              />
            </label>
            <label className="flex h-10 items-center gap-2">
              <input type="checkbox" checked={ilimitado} onChange={(e) => setIlimitado(e.target.checked)} />
              Ilimitado
            </label>
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1 font-medium">Valor mensal por ciclo (R$)</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {CICLOS.map(({ cycle }) => (
                <label key={cycle} className="grid gap-1">
                  <span className="text-xs text-muted-foreground">{CYCLE_LABEL[cycle]}</span>
                  <Input
                    inputMode="decimal"
                    placeholder={cycle === "mensal" ? "130,00" : "opcional"}
                    value={precos[cycle]}
                    onChange={(e) => setPrecos({ ...precos, [cycle]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Semestral e anual são cobrados mês a mês, com o valor mensal informado. Deixe vazio para não oferecer o ciclo.
            </p>
          </fieldset>

          <label className="grid gap-1.5">
            <span className="font-medium">Benefícios (um por linha)</span>
            <Textarea rows={4} value={beneficios} onChange={(e) => setBeneficios(e.target.value)} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
            Plano ativo (aparece para matrícula)
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando}>
            {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar plano
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
