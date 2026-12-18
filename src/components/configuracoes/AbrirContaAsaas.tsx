import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { soDigitos, temErrosDaSubconta, TIPOS_DE_EMPRESA, validarSubconta, type EntradaDaSubconta, type ErrosDaSubconta } from "@/lib/subconta-asaas";
import { criarSubcontaFn } from "@/services/integracoes.functions";

const ROTULO_EMPRESA: Record<(typeof TIPOS_DE_EMPRESA)[number], string> = { MEI: "MEI", LIMITED: "Ltda.", INDIVIDUAL: "Empresário individual", ASSOCIATION: "Associação" };

/** Abre a conta Asaas da academia pelo próprio sistema: o dinheiro dos alunos cai nela, direto, sem passar pela plataforma. */
export function AbrirContaAsaas({ aoCriar }: { aoCriar: (r: { webhookAutomatico: boolean; tokenDoWebhook: string | null; emailDeAtivacao: string }) => void }) {
  const queryClient = useQueryClient();
  const criar = useServerFn(criarSubcontaFn);
  const [f, setF] = useState({ nome: "", email: "", cpfCnpj: "", telefone: "", cep: "", endereco: "", numero: "", bairro: "", faturamento: "", nascimento: "", tipoEmpresa: "MEI" as (typeof TIPOS_DE_EMPRESA)[number] });
  const [erros, setErros] = useState<ErrosDaSubconta>({});
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((v) => ({ ...v, [k]: e.target.value }));

  const pj = soDigitos(f.cpfCnpj).length > 11;
  const entrada = (): EntradaDaSubconta => ({
    nome: f.nome, email: f.email, cpfCnpj: f.cpfCnpj, telefone: f.telefone, cep: f.cep, endereco: f.endereco, numero: f.numero, bairro: f.bairro,
    faturamentoMensal: Number(f.faturamento.replace(/\./g, "").replace(",", ".")),
    ...(pj ? { tipoEmpresa: f.tipoEmpresa } : { nascimento: f.nascimento }),
  });

  const abrir = useMutation({
    mutationFn: () => criar({ data: entrada() }),
    onSuccess: (r) => {
      toast.success("Conta aberta. Falta só ativar pelo e-mail do Asaas.");
      void queryClient.invalidateQueries({ queryKey: ["asaas-da-academia"] });
      aoCriar(r);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const campo = (k: keyof EntradaDaSubconta, id: keyof typeof f, rotulo: string, extra: Record<string, string> = {}) => (
    <div className="space-y-1">
      <Label htmlFor={`sc-${id}`}>{rotulo}</Label>
      <Input id={`sc-${id}`} value={f[id]} onChange={set(id)} aria-invalid={!!erros[k]} {...extra} />
      {erros[k] && <p className="text-xs text-destructive">{erros[k]}</p>}
    </div>
  );

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        const e = validarSubconta(entrada());
        setErros(e);
        if (!temErrosDaSubconta(e)) abrir.mutate();
      }}
    >
      <p className="text-sm text-muted-foreground">
        Abrimos uma conta Asaas no nome da academia. Os pagamentos dos alunos caem nela, direto. Depois o Asaas manda um e-mail para você definir a senha e enviar os documentos.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {campo("nome", "nome", "Nome ou razão social")}
        {campo("email", "email", "E-mail do titular", { type: "email" })}
        {campo("cpfCnpj", "cpfCnpj", "CPF ou CNPJ")}
        {campo("telefone", "telefone", "Celular com DDD")}
        {pj ? (
          <div className="space-y-1">
            <Label htmlFor="sc-tipo">Tipo da empresa</Label>
            <select id="sc-tipo" value={f.tipoEmpresa} onChange={set("tipoEmpresa")} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
              {TIPOS_DE_EMPRESA.map((t) => (
                <option key={t} value={t}>{ROTULO_EMPRESA[t]}</option>
              ))}
            </select>
            {erros.tipoEmpresa && <p className="text-xs text-destructive">{erros.tipoEmpresa}</p>}
          </div>
        ) : (
          campo("nascimento", "nascimento", "Data de nascimento", { type: "date" })
        )}
        {campo("faturamentoMensal", "faturamento", "Faturamento mensal estimado (R$)", { inputMode: "decimal" })}
        {campo("cep", "cep", "CEP")}
        {campo("endereco", "endereco", "Rua")}
        {campo("numero", "numero", "Número")}
        {campo("bairro", "bairro", "Bairro")}
      </div>
      <Button type="submit" disabled={abrir.isPending}>
        {abrir.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Abrir minha conta Asaas
      </Button>
    </form>
  );
}
