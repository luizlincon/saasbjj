import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { linkDoPainel, type TipoChavePix } from "@/lib/afiliados";
import { cadastrarAfiliadoFn, conferirConviteFn } from "@/services/afiliados-publico.functions";

/**
 * Cadastro de afiliado pelo convite que a administração enviou (link de uso único). Página pública e sem menu.
 * Depois de enviar, a pessoa recebe o link do painel dela; o cadastro só passa a valer quando a administração aprova.
 */
export const Route = createFileRoute("/afiliado-cadastro")({
  validateSearch: (s: Record<string, unknown>): { c?: string } => (typeof s["c"] === "string" ? { c: s["c"].slice(0, 80) } : {}),
  head: () => ({
    meta: [
      { title: "Seja afiliado — Progressive BJJ" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CadastroDeAfiliado,
});

function CadastroDeAfiliado() {
  const { c } = Route.useSearch();
  const conferir = useServerFn(conferirConviteFn);
  const cadastrar = useServerFn(cadastrarAfiliadoFn);
  const [f, setF] = useState({ nome: "", cpf: "", telefone: "", email: "", pixTipo: "EMAIL" as TipoChavePix, pixChave: "" });
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["afiliado-convite", c],
    enabled: !!c,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: () => conferir({ data: { convite: c! } }),
  });

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!c || enviando) return;
    setEnviando(true);
    try {
      const r = await cadastrar({ data: { convite: c, nome: f.nome, cpf: f.cpf, telefone: f.telefone || null, email: f.email || null, pixTipo: f.pixTipo, pixChave: f.pixChave } });
      if (!r.ok) return void toast.error(r.erro);
      setFeito(r.tokenPainel);
    } catch {
      toast.error("Não consegui enviar. Confira a conexão e tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  const link = feito ? linkDoPainel(window.location.origin, feito) : null;
  const copiar = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não consegui copiar. Selecione o link e copie à mão.");
    }
  };

  return (
    <div className="min-h-dvh bg-background px-4 py-10 text-foreground">
      <div className="mx-auto max-w-lg space-y-6">
        <div className="flex justify-center">
          <Logo variant="light" />
        </div>

        {feito && link ? (
          <div className="space-y-4 rounded-xl border border-border bg-card p-6">
            <h1 className="font-display text-2xl">Cadastro enviado!</h1>
            <p className="text-sm text-muted-foreground">
              A administração vai analisar e aprovar o seu cadastro. Quando for aprovado, o seu link de indicação passa a valer e você ganha comissão
              por cada pessoa nova que se matricular e pagar a 1ª mensalidade.
            </p>
            <div className="space-y-2 rounded-lg border border-border bg-background/60 p-3">
              <p className="text-sm font-medium">Guarde o link do seu painel (é o seu acesso, não compartilhe):</p>
              <p className="break-all text-sm text-muted-foreground">{link}</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => void copiar()}>Copiar link</Button>
                <Button asChild size="sm">
                  <a href={link}>Abrir meu painel</a>
                </Button>
              </div>
            </div>
          </div>
        ) : !c || (!isLoading && (!data || !data.valido)) ? (
          <div className="space-y-2 rounded-xl border border-border bg-card p-6 text-center">
            <h1 className="font-display text-2xl">Convite indisponível</h1>
            <p className="text-sm text-muted-foreground">
              {data && "limite" in data && data.limite
                ? "Muitas tentativas. Aguarde alguns minutos e abra o link de novo."
                : "Este convite já foi usado, venceu ou não existe. Peça um novo à administração da Progressive."}
            </p>
          </div>
        ) : isLoading ? (
          <Skeleton className="h-72" />
        ) : (
          <form onSubmit={enviar} className="space-y-4 rounded-xl border border-border bg-card p-6">
            <div>
              <h1 className="font-display text-2xl">Seja afiliado Progressive</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Você ganha um link e recebe comissão sobre a 1ª mensalidade de cada pessoa nova que se matricular por ele. A administração aprova o seu cadastro.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ac-nome">Nome completo</Label>
              <Input id="ac-nome" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={120} required autoComplete="name" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ac-cpf">CPF</Label>
              <Input id="ac-cpf" inputMode="numeric" value={f.cpf} onChange={(e) => setF({ ...f, cpf: e.target.value })} placeholder="Só números" required />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ac-tel">WhatsApp</Label>
                <Input id="ac-tel" inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} autoComplete="tel" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ac-email">E-mail</Label>
                <Input id="ac-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ac-pix-tipo">Tipo da chave Pix</Label>
                <select id="ac-pix-tipo" value={f.pixTipo} onChange={(e) => setF({ ...f, pixTipo: e.target.value as TipoChavePix })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm">
                  <option value="EMAIL">E-mail</option>
                  <option value="CPF">CPF</option>
                  <option value="CNPJ">CNPJ</option>
                  <option value="PHONE">Telefone</option>
                  <option value="EVP">Chave aleatória</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ac-pix">Chave Pix</Label>
                <Input id="ac-pix" value={f.pixChave} onChange={(e) => setF({ ...f, pixChave: e.target.value })} required />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">A comissão é paga por Pix nesta chave. Você não pode ganhar com a sua própria matrícula nem a da sua família.</p>
            <Button type="submit" className="w-full" disabled={enviando}>{enviando ? "Enviando…" : "Enviar cadastro"}</Button>
          </form>
        )}
      </div>
    </div>
  );
}
