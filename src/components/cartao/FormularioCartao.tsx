import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bandeiraDe, mascaraNumero, mascaraValidade, ROTULO_BANDEIRA, type DadosCartao } from "@/lib/cartao";

export const CARTAO_VAZIO: DadosCartao = { nome: "", numero: "", validade: "", ccv: "", cep: "", numeroEndereco: "" };

/** Formulário do cartão de crédito. Os dados ficam só na memória desta tela: nada vai para o armazenamento do navegador. */
export function FormularioCartao({
  valor,
  onChange,
  valorMensal,
  desabilitado,
}: {
  valor: DadosCartao;
  onChange: (v: DadosCartao) => void;
  /** Quando informado, o aviso mostra quanto será cobrado todo mês. */
  valorMensal?: string;
  desabilitado?: boolean;
}) {
  const set = (campo: keyof DadosCartao, v: string) => onChange({ ...valor, [campo]: v });
  const bandeira = bandeiraDe(valor.numero);
  return (
    <div className="space-y-3 rounded-lg border border-border p-4" data-testid="formulario-cartao">
      <div className="space-y-1.5">
        <Label htmlFor="cc-nome">Nome como está no cartão</Label>
        <Input id="cc-nome" autoComplete="cc-name" value={valor.nome} disabled={desabilitado} onChange={(e) => set("nome", e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cc-numero">
          Número do cartão{bandeira !== "desconhecida" && <span className="ml-2 text-xs text-primary">{ROTULO_BANDEIRA[bandeira]}</span>}
        </Label>
        <Input
          id="cc-numero"
          inputMode="numeric"
          autoComplete="cc-number"
          placeholder="0000 0000 0000 0000"
          value={valor.numero}
          disabled={desabilitado}
          onChange={(e) => set("numero", mascaraNumero(e.target.value))}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="cc-validade">Validade</Label>
          <Input id="cc-validade" inputMode="numeric" autoComplete="cc-exp" placeholder="MM/AA" value={valor.validade} disabled={desabilitado} onChange={(e) => set("validade", mascaraValidade(e.target.value))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cc-ccv">Código de segurança</Label>
          <Input id="cc-ccv" inputMode="numeric" autoComplete="cc-csc" maxLength={4} placeholder="CVV" value={valor.ccv} disabled={desabilitado} onChange={(e) => set("ccv", e.target.value.replace(/\D/g, ""))} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="cc-cep">CEP da fatura do cartão</Label>
          <Input id="cc-cep" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" maxLength={9} value={valor.cep} disabled={desabilitado} onChange={(e) => {
            const n = e.target.value.replace(/\D/g, "").slice(0, 8);
            set("cep", n.length > 5 ? `${n.slice(0, 5)}-${n.slice(5)}` : n);
          }} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cc-endnum">Número do endereço</Label>
          <Input id="cc-endnum" autoComplete="off" maxLength={10} value={valor.numeroEndereco} disabled={desabilitado} onChange={(e) => set("numeroEndereco", e.target.value)} />
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        O cartão fica guardado com segurança no Asaas (a academia não vê nem guarda o número) e será cobrado automaticamente todo mês
        {valorMensal ? ` (${valorMensal})` : ""}, um débito para cada aluno. Você pode trocar o cartão ou cancelar quando quiser.
      </p>
    </div>
  );
}
