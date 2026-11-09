import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isValidCPF, maskCPF, onlyDigits } from "@/lib/format";
import { localizarTitularFn } from "@/services/titular.functions";

export type Vinculo = "filho" | "conjuge";

export interface TitularIdentificado {
  vinculo: Vinculo;
  /** Nome como foi mostrado na pergunta (completo se a pessoa está logada como ela mesma, abreviado nos demais casos). */
  nomeExibicao: string;
  ehVoce: boolean;
  cpf: string;
  /** Só quando a pessoa está logada como ela mesma. */
  dados?: { full_name: string; cpf: string; phone: string; email: string } | undefined;
}

type Etapa = "carregando" | "cpf" | "confirmar" | "nao" | "vinculo";

/**
 * Cadastro de dependente de quem já é aluno: "Você é o aluno X?" → "Filho(a) ou Cônjuge?" → segue o fluxo normal.
 * Se a pessoa está logada, o sistema já sabe quem ela é; se não, ela informa o CPF. Quem não está logada vê só o nome
 * abreviado (privacidade) e confirma o nome completo no passo seguinte da matrícula.
 */
export function IdentificarTitularDialog({
  aberto,
  logado,
  onFechar,
  onSemCadastro,
  onConcluir,
}: {
  aberto: boolean;
  logado: boolean;
  onFechar: () => void;
  /** "Ainda não sou aluno": segue o cadastro Kids normal, com responsável novo. */
  onSemCadastro: () => void;
  onConcluir: (t: TitularIdentificado) => void;
}) {
  const localizar = useServerFn(localizarTitularFn);
  const [etapa, setEtapa] = useState<Etapa>("cpf");
  const [cpf, setCpf] = useState("");
  const [achado, setAchado] = useState<{ nomeExibicao: string; ehVoce: boolean; dados?: TitularIdentificado["dados"] } | null>(null);
  const [erro, setErro] = useState("");
  const [buscando, setBuscando] = useState(false);

  // Ao abrir: quem está logado é reconhecido pelo login; os demais informam o CPF.
  useEffect(() => {
    if (!aberto) return;
    setErro("");
    setAchado(null);
    setCpf("");
    if (!logado) return void setEtapa("cpf");
    setEtapa("carregando");
    void localizar({ data: {} })
      .then((r) => {
        if (r.encontrado) {
          setAchado({ nomeExibicao: r.nomeExibicao, ehVoce: r.ehVoce, ...(r.dados ? { dados: r.dados } : {}) });
          setCpf(maskCPF(r.dados?.cpf ?? ""));
          setEtapa("confirmar");
        } else setEtapa("cpf");
      })
      .catch(() => setEtapa("cpf"));
  }, [aberto, logado, localizar]);

  const procurar = async () => {
    setErro("");
    if (!isValidCPF(cpf)) return void setErro("Informe um CPF válido.");
    setBuscando(true);
    try {
      const r = await localizar({ data: { cpf } });
      if (!r.encontrado) {
        setErro("Não encontramos um aluno com este CPF. Confira o número, ou escolha “Ainda não sou aluno”.");
        return;
      }
      setAchado({ nomeExibicao: r.nomeExibicao, ehVoce: r.ehVoce, ...(r.dados ? { dados: r.dados } : {}) });
      setEtapa("confirmar");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui procurar agora. Tente de novo.");
    } finally {
      setBuscando(false);
    }
  };

  const concluir = (vinculo: Vinculo) => {
    if (!achado) return;
    onConcluir({ vinculo, nomeExibicao: achado.nomeExibicao, ehVoce: achado.ehVoce, cpf: onlyDigits(cpf), dados: achado.dados });
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-xl">
            <Users className="h-5 w-5 text-primary" aria-hidden />
            {etapa === "vinculo" ? "Quem você vai cadastrar?" : etapa === "confirmar" ? "Encontramos um cadastro" : "Cadastro de dependente"}
          </DialogTitle>
          <DialogDescription>
            {etapa === "cpf" && "Se você já é aluno da Progressive, informe seu CPF para cadastrar seu filho(a) ou cônjuge como dependente."}
            {etapa === "confirmar" && "Confirme para continuar."}
            {etapa === "vinculo" && "O cadastro novo será vinculado a você como dependente."}
            {etapa === "nao" && "Tudo bem."}
            {etapa === "carregando" && "Procurando o seu cadastro…"}
          </DialogDescription>
        </DialogHeader>

        {etapa === "carregando" && (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        )}

        {etapa === "cpf" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="titular-cpf">Seu CPF</Label>
              <Input
                id="titular-cpf"
                inputMode="numeric"
                autoComplete="off"
                value={cpf}
                onChange={(e) => setCpf(maskCPF(e.target.value))}
                onKeyDown={(e) => e.key === "Enter" && void procurar()}
              />
              {erro && (
                <p role="alert" className="text-sm text-destructive">
                  {erro}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button onClick={() => void procurar()} disabled={buscando} className="flex-1">
                {buscando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Procurar meu cadastro
              </Button>
              <Button variant="outline" onClick={onSemCadastro} className="flex-1">
                Ainda não sou aluno
              </Button>
            </div>
          </div>
        )}

        {etapa === "confirmar" && achado && (
          <div className="space-y-5">
            <p className="text-lg">
              Você é o aluno <strong>{achado.nomeExibicao}</strong>?
            </p>
            <div className="flex gap-3">
              <Button className="flex-1" onClick={() => setEtapa("vinculo")}>
                Sim, sou eu
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => setEtapa("nao")}>
                Não
              </Button>
            </div>
          </div>
        )}

        {etapa === "nao" && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Esse cadastro não é seu. Se você digitou o CPF errado, tente de novo. Se o problema continuar, fale com a recepção.
            </p>
            <div className="flex gap-3">
              <Button className="flex-1" onClick={() => { setErro(""); setAchado(null); setCpf(""); setEtapa("cpf"); }}>
                Digitar outro CPF
              </Button>
              <Button variant="outline" className="flex-1" onClick={onFechar}>
                Fechar
              </Button>
            </div>
          </div>
        )}

        {etapa === "vinculo" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              onClick={() => concluir("filho")}
              className="rounded-xl border-2 border-border p-5 text-center transition-colors hover:border-primary hover:bg-primary/5"
            >
              <span className="block font-display text-lg uppercase tracking-wider">Filho(a)</span>
              <span className="mt-1 block text-xs text-muted-foreground">Menor de idade. Você é o responsável.</span>
            </button>
            <button
              onClick={() => concluir("conjuge")}
              className="rounded-xl border-2 border-border p-5 text-center transition-colors hover:border-primary hover:bg-primary/5"
            >
              <span className="block font-display text-lg uppercase tracking-wider">Cônjuge</span>
              <span className="mt-1 block text-xs text-muted-foreground">Adulto, com cadastro próprio. Você paga.</span>
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
