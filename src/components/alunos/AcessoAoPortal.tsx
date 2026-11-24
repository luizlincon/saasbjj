import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, Copy, KeyRound, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { aplicarAcessoFn, consultarAcessosFn } from "@/services/acesso-aluno.functions";
import type { AcessoDaPessoa, ResultadoDeAcesso } from "@/services/acesso-aluno.server";
import type { ModoDeSenha } from "@/lib/acesso-aluno";

/**
 * Acesso ao portal (só administração): com qual e-mail cada pessoa entra e redefinição da senha. Aluno menor não tem conta
 * própria: quem entra é o responsável, então a lista mostra os responsáveis. A senha redefinida só vale até o primeiro
 * acesso, quando a pessoa é obrigada a trocá-la.
 */

const PARENTESCO: Record<string, string> = { mae: "Mãe", pai: "Pai", avo: "Avó/Avô", tio: "Tio(a)", conjuge: "Cônjuge", outro: "Responsável" };

const quando = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null;

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success("Copiado");
  } catch {
    toast.error("Não consegui copiar. Selecione e copie à mão.");
  }
}

export function AcessoAoPortal({ studentId }: { studentId: string }) {
  const consultar = useServerFn(consultarAcessosFn);
  const [alvo, setAlvo] = useState<AcessoDaPessoa | null>(null);
  const { data, isLoading, error } = useQuery({ queryKey: ["acessos", studentId], queryFn: () => consultar({ data: { studentId } }) });

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
        <div>
          <h2 className="font-semibold">Acesso ao portal</h2>
          <p className="text-xs text-muted-foreground">
            {data?.aluno.menor
              ? "Aluno menor de idade: quem entra no portal é o responsável. É com este e-mail que o aluno acessa."
              : "E-mail com o qual o aluno entra no portal e redefinição de senha."}
          </p>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="mt-4 h-20 w-full" />
      ) : error ? (
        <p className="mt-4 text-sm text-destructive">Não consegui carregar o acesso: {(error as Error).message}</p>
      ) : data && data.pessoas.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Este aluno menor não tem responsável cadastrado. Cadastre um responsável para criar o acesso.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {data?.pessoas.map((p) => (
            <li key={p.chave} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium">
                  {p.nome}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {p.tipo === "aluno" ? "Aluno" : (p.parentesco && PARENTESCO[p.parentesco]) || "Responsável"}
                    {p.pagador && " · paga a matrícula"}
                  </span>
                </p>
                <p className="flex flex-wrap items-center gap-1.5 text-sm">
                  <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                  {p.emailLogin ?? p.emailCadastro ? (
                    <>
                      <span className="break-all">{p.emailLogin ?? p.emailCadastro}</span>
                      <button type="button" onClick={() => void copiar((p.emailLogin ?? p.emailCadastro) as string)} className="text-muted-foreground hover:text-foreground" aria-label="Copiar e-mail" title="Copiar e-mail">
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <span className="text-destructive">Sem e-mail cadastrado</span>
                  )}
                </p>
                {p.divergente && (
                  <p className="flex items-start gap-1.5 text-xs text-warning">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      O cadastro diz <strong>{p.emailCadastro}</strong>, mas a conta entra com <strong>{p.emailLogin}</strong>. Quem digita o e-mail do cadastro não consegue entrar: avise o login certo ou corrija.
                    </span>
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {p.temConta
                    ? p.ultimoAcesso
                      ? `Último acesso: ${quando(p.ultimoAcesso)}`
                      : "Tem conta, mas ainda não entrou"
                    : "Ainda sem conta de acesso"}
                  {p.temConta && p.trocarSenha && " · vai precisar trocar a senha no próximo acesso"}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setAlvo(p)}>
                {p.temConta ? "Redefinir senha" : "Criar acesso"}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <RedefinirDialog studentId={studentId} pessoa={alvo} onFechar={() => setAlvo(null)} />
    </section>
  );
}

function RedefinirDialog({ studentId, pessoa, onFechar }: { studentId: string; pessoa: AcessoDaPessoa | null; onFechar: () => void }) {
  const aplicar = useServerFn(aplicarAcessoFn);
  const qc = useQueryClient();
  const [modo, setModo] = useState<ModoDeSenha>("gerar");
  const [senha, setSenha] = useState("");
  const [email, setEmail] = useState("");
  const [resultado, setResultado] = useState<ResultadoDeAcesso | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);

  // Ao trocar de pessoa, recomeça o formulário (sem useEffect: compara a chave da pessoa que abriu o diálogo).
  if (pessoa && aberta !== pessoa.chave) {
    setAberta(pessoa.chave);
    setModo(pessoa.temCpf ? "cpf" : "gerar");
    setSenha("");
    setEmail(pessoa.emailLogin ?? pessoa.emailCadastro ?? "");
    setResultado(null);
  }
  if (!pessoa && aberta !== null) setAberta(null);

  const emailAtual = pessoa?.emailLogin ?? pessoa?.emailCadastro ?? "";
  const emailMudou = email.trim().toLowerCase() !== emailAtual.trim().toLowerCase();

  const executar = useMutation({
    mutationFn: async () => {
      if (!pessoa) throw new Error("Sem pessoa selecionada.");
      return aplicar({
        data: {
          studentId,
          alvo: { tipo: pessoa.tipo, id: pessoa.id },
          modo,
          ...(modo === "definir" ? { senha } : {}),
          ...(emailMudou && email.trim() ? { novoEmail: email.trim() } : {}),
        },
      });
    },
    onSuccess: (r) => {
      setResultado(r);
      void qc.invalidateQueries({ queryKey: ["acessos", studentId] });
      void qc.invalidateQueries({ queryKey: ["student", studentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={!!pessoa} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        {pessoa && !resultado && (
          <>
            <DialogHeader>
              <DialogTitle>{pessoa.temConta ? "Redefinir senha" : "Criar acesso"}</DialogTitle>
              <DialogDescription>
                {pessoa.nome}. Depois disso a pessoa precisa trocar a senha no primeiro acesso.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <fieldset className="space-y-2">
                <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Nova senha</legend>
                {(
                  [
                    ["cpf", "Usar o CPF (só números)", pessoa.temCpf ? "É a senha inicial padrão do portal." : "Sem CPF válido cadastrado.", !pessoa.temCpf],
                    ["gerar", "Gerar uma senha aleatória", "Aparece uma vez, para você passar à pessoa.", false],
                    ["definir", "Digitar uma senha", "Mínimo de 8 caracteres, sem espaços.", false],
                  ] as const
                ).map(([valor, titulo, apoio, desligado]) => (
                  <label key={valor} className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm ${modo === valor ? "border-primary bg-primary/5" : "border-border"} ${desligado ? "cursor-not-allowed opacity-50" : ""}`}>
                    <input type="radio" name="modo-senha" className="mt-1" checked={modo === valor} disabled={desligado} onChange={() => setModo(valor)} />
                    <span>
                      <span className="block font-medium">{titulo}</span>
                      <span className="block text-xs text-muted-foreground">{apoio}</span>
                    </span>
                  </label>
                ))}
                {modo === "definir" && <Input value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha provisória" autoComplete="off" maxLength={72} />}
              </fieldset>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">E-mail de login</span>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemplo.com" autoComplete="off" maxLength={200} />
                {emailMudou && email.trim() && <span className="block text-xs text-warning">O e-mail do login e do cadastro será trocado por este.</span>}
              </label>

              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={onFechar}>
                  Cancelar
                </Button>
                <Button onClick={() => executar.mutate()} disabled={executar.isPending || (modo === "definir" && senha.length === 0) || (!pessoa.temConta && !email.trim())}>
                  {executar.isPending ? "Salvando…" : pessoa.temConta ? "Redefinir" : "Criar acesso"}
                </Button>
              </div>
            </div>
          </>
        )}

        {pessoa && resultado && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Check className="h-5 w-5 text-success" /> {resultado.criada ? "Acesso criado" : "Senha redefinida"}
              </DialogTitle>
              <DialogDescription>Passe estes dados para {pessoa.nome}. Ela precisa trocar a senha no primeiro acesso.</DialogDescription>
            </DialogHeader>
            <dl className="space-y-3 rounded-md border border-border bg-muted/40 p-4 text-sm">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">E-mail</dt>
                <dd className="flex items-center gap-2 break-all font-medium">
                  {resultado.emailLogin}
                  <button type="button" onClick={() => void copiar(resultado.emailLogin)} aria-label="Copiar e-mail" className="text-muted-foreground hover:text-foreground">
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Senha</dt>
                <dd className="flex items-center gap-2 font-medium">
                  {resultado.senhaGerada ? (
                    <>
                      <code className="num text-base tracking-wider">{resultado.senhaGerada}</code>
                      <button type="button" onClick={() => void copiar(resultado.senhaGerada as string)} aria-label="Copiar senha" className="text-muted-foreground hover:text-foreground">
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : modo === "cpf" ? (
                    "O CPF, só os números"
                  ) : (
                    "A que você digitou"
                  )}
                </dd>
              </div>
            </dl>
            {resultado.senhaGerada && <p className="text-xs text-muted-foreground">Esta senha não fica guardada em lugar nenhum: copie agora. Se perder, é só gerar outra.</p>}
            <div className="flex justify-end">
              <Button onClick={onFechar}>Concluir</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
