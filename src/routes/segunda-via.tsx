import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Check, Copy, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { MarcaAcademia } from "@/components/brand/MarcaAcademia";
import { academiaAtualFn } from "@/services/academia.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateBR, money } from "@/lib/format";
import { celularCompleto, mascaraCelular } from "@/lib/segunda-via";
import { buscarAlunosSegundaViaFn, gerarSegundaViaFn } from "@/services/segunda-via.functions";
import type { AlunoSegundaVia, CobrancaSegundaVia } from "@/services/segunda-via.server";

export const Route = createFileRoute("/segunda-via")({
  loader: async () => ({ academia: await academiaAtualFn().catch(() => null) }),
  head: ({ loaderData }) => ({
    meta: [
      { title: `2ª via da mensalidade — ${loaderData?.academia?.nome ?? "FlowFight Academy"}` },
      { name: "description", content: "Pague sua mensalidade por PIX só com o número do celular." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SegundaViaPage,
});

type Etapa = "celular" | "confirmar" | "pagar";

function SegundaViaPage() {
  const { academia } = Route.useLoaderData();
  const buscar = useServerFn(buscarAlunosSegundaViaFn);
  const gerar = useServerFn(gerarSegundaViaFn);
  const [etapa, setEtapa] = useState<Etapa>("celular");
  const [telefone, setTelefone] = useState("");
  const [alunos, setAlunos] = useState<AlunoSegundaVia[]>([]);
  const [escolhido, setEscolhido] = useState<AlunoSegundaVia | null>(null);
  const [cobrancas, setCobrancas] = useState<CobrancaSegundaVia[]>([]);
  const [carregando, setCarregando] = useState(false);

  const erro = (e: unknown) => toast.error(e instanceof Error ? e.message : "Não foi possível continuar.");

  const procurar = async () => {
    setCarregando(true);
    try {
      const lista = await buscar({ data: { telefone } });
      if (!lista.length) {
        toast.error("Não encontramos esse número. Confira o celular ou fale com a recepção.");
        return;
      }
      setAlunos(lista);
      setEtapa("confirmar");
    } catch (e) {
      erro(e);
    } finally {
      setCarregando(false);
    }
  };

  const confirmar = async (aluno: AlunoSegundaVia) => {
    setCarregando(true);
    try {
      setCobrancas(await gerar({ data: { telefone, studentId: aluno.id } }));
      setEscolhido(aluno);
      setEtapa("pagar");
    } catch (e) {
      erro(e);
    } finally {
      setCarregando(false);
    }
  };

  const voltar = () => {
    setEtapa("celular");
    setEscolhido(null);
    setCobrancas([]);
  };

  return (
    <div className="min-h-dvh bg-background px-4 py-8 text-foreground">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <MarcaAcademia marca={academia} />
          <Link to="/academia" className="text-sm text-muted-foreground hover:text-foreground">
            Início
          </Link>
        </div>

        <h1 className="font-display text-3xl">2ª via da mensalidade</h1>
        <p className="mt-1 text-sm text-muted-foreground">Sem login e sem senha: só o celular cadastrado na academia.</p>

        <div className="mt-6 rounded-lg border border-border bg-card p-5">
          {etapa === "celular" && (
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void procurar();
              }}
            >
              <label className="grid gap-1.5 text-sm font-medium">
                Celular com DDD
                <Input
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="(11) 98765-4321"
                  value={telefone}
                  maxLength={15}
                  onChange={(e) => setTelefone(mascaraCelular(e.target.value))}
                />
                <span className="text-xs font-normal text-muted-foreground">
                  Digite o DDD e o número. Ex.: (11) 98765-4321
                </span>
                {telefone.replace(/\D/g, "").length >= 11 && !celularCompleto(telefone) && (
                  <span className="text-xs font-normal text-destructive">
                    Esse número não parece válido. Confira o DDD e o 9 do começo.
                  </span>
                )}
              </label>
              <Button type="submit" disabled={carregando || !celularCompleto(telefone)}>
                {carregando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                Buscar
              </Button>
            </form>
          )}

          {etapa === "confirmar" && (
            <div className="grid gap-4">
              <p className="text-sm font-medium">Confirme se é esse aluno:</p>
              <ul className="grid gap-3">
                {alunos.map((a) => (
                  <li key={a.id} className="flex items-center gap-4 rounded-md border border-border p-3">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-border bg-muted">
                      {a.foto ? (
                        <img src={a.foto} alt={a.nome} className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-xl font-semibold text-muted-foreground">
                          {a.nome.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{a.nome}</p>
                    </div>
                    <Button size="sm" disabled={carregando} onClick={() => void confirmar(a)}>
                      É ele(a)
                    </Button>
                  </li>
                ))}
              </ul>
              <Button variant="ghost" onClick={voltar}>
                <ArrowLeft className="mr-1.5 h-4 w-4" /> Não é meu aluno / trocar número
              </Button>
            </div>
          )}

          {etapa === "pagar" && escolhido && (
            <div className="grid gap-4">
              <p className="text-sm">
                Mensalidade atual de <strong>{escolhido.nome}</strong>
              </p>
              {cobrancas.length === 0 && (
                <p className="flex items-center gap-2 rounded-md bg-muted p-3 text-sm">
                  <Check className="h-4 w-4 text-success" /> Tudo em dia. Não há mensalidade em aberto.
                </p>
              )}
              {cobrancas.map((c) => (
                <CartaoPix key={c.id} c={c} />
              ))}
              <p className="text-center text-xs text-muted-foreground">
                Para ver outras mensalidades e o histórico,{" "}
                <Link to="/auth" className="underline">
                  entre com login e senha
                </Link>
                .
              </p>
              <Button variant="ghost" onClick={voltar}>
                <ArrowLeft className="mr-1.5 h-4 w-4" /> Voltar
              </Button>
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          Depois de pagar, a baixa é automática. Dúvidas? Fale com a recepção da academia.
        </p>
      </div>
    </div>
  );
}

function CartaoPix({ c }: { c: CobrancaSegundaVia }) {
  const copiar = async () => {
    if (!c.pixCopiaECola) return;
    try {
      await navigator.clipboard.writeText(c.pixCopiaECola);
      toast.success("PIX copiado. Cole no app do seu banco.");
    } catch {
      toast.error("Não consegui copiar. Segure o texto para copiar manualmente.");
    }
  };
  return (
    <div className="grid gap-3 rounded-md border border-border p-4">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{c.descricao}</p>
          <p className={`text-xs ${c.atrasada ? "text-destructive" : "text-muted-foreground"}`}>
            {c.atrasada ? "Venceu em " : "Vence em "}
            {dateBR(c.vencimento)}
          </p>
        </div>
        <p className="num text-lg font-semibold">{money(c.valor)}</p>
      </div>
      {c.pixCopiaECola ? (
        <>
          {c.qrCode && (
            <img
              src={`data:image/png;base64,${c.qrCode}`}
              alt="QR Code PIX"
              className="mx-auto h-44 w-44 rounded bg-white p-1"
            />
          )}
          <p className="break-all rounded bg-muted p-2 font-mono text-[11px] leading-snug">{c.pixCopiaECola}</p>
          <Button onClick={() => void copiar()}>
            <Copy className="mr-1.5 h-4 w-4" /> Copiar PIX
          </Button>
        </>
      ) : c.linkFatura ? (
        <Button asChild variant="outline">
          <a href={c.linkFatura} target="_blank" rel="noreferrer">
            Abrir fatura para pagar
          </a>
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">PIX indisponível agora. Fale com a recepção.</p>
      )}
    </div>
  );
}
