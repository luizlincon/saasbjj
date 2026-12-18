import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sugerirSlug, TRIAL_DIAS_PADRAO, validarCadastro, temErros, type ErrosDoCadastro } from "@/lib/academia-cadastro";
import { criarAcademiaFn } from "@/services/academia-cadastro.functions";

/** Cadastro de uma nova academia no SaaS: cria a academia (com teste grátis) e o acesso do dono. */
export const Route = createFileRoute("/criar-academia")({
  head: () => ({ meta: [{ title: "Criar minha academia" }, { name: "robots", content: "noindex" }] }),
  component: CriarAcademia,
});

function CriarAcademia() {
  const navigate = useNavigate();
  const [nomeAcademia, setNomeAcademia] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEditado, setSlugEditado] = useState(false);
  const [nomeDono, setNomeDono] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [telefone, setTelefone] = useState("");
  const [erros, setErros] = useState<ErrosDoCadastro>({});
  const [busy, setBusy] = useState(false);

  const trocarNome = (v: string) => {
    setNomeAcademia(v);
    if (!slugEditado) setSlug(sugerirSlug(v));
  };

  const enviar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const entrada = { nomeAcademia, slug, nomeDono, email, senha, telefone };
    const locais = validarCadastro(entrada);
    setErros(locais);
    if (temErros(locais)) return;
    setBusy(true);
    try {
      const r = await criarAcademiaFn({ data: entrada });
      if (!r.ok) {
        setErros(r.erros);
        if ("mensagem" in r && r.mensagem) toast.error(r.mensagem);
        return;
      }
      // Já entra com a conta recém-criada e abre o passo a passo; se o login falhar, cai na tela de entrada.
      const { supabase } = await import("@/integrations/supabase/client");
      const { error: eLogin } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: senha });
      if (eLogin) {
        toast.success("Academia criada! Entre com seu e-mail e senha.");
        await navigate({ to: "/auth" });
        return;
      }
      toast.success("Academia criada! Vamos configurar os primeiros passos.");
      await navigate({ to: "/primeiros-passos" });
    } catch {
      toast.error("Não foi possível criar a academia agora. Tente de novo em instantes.");
    } finally {
      setBusy(false);
    }
  };

  const campo = (id: keyof ErrosDoCadastro, rotulo: string, valor: string, set: (v: string) => void, extra: Record<string, string> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input id={id} value={valor} onChange={(e) => set(e.target.value)} aria-invalid={!!erros[id]} {...extra} />
      {erros[id] && <p className="text-xs text-destructive">{erros[id]}</p>}
    </div>
  );

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <form onSubmit={enviar} className="w-full max-w-md space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-6 w-6" />
          <h1 className="font-display text-2xl">Criar minha academia</h1>
        </div>
        <p className="text-sm text-muted-foreground">{TRIAL_DIAS_PADRAO} dias para testar, sem cartão. Depois você escolhe o plano.</p>

        {campo("nomeAcademia", "Nome da academia", nomeAcademia, trocarNome, { autoComplete: "organization" })}
        {campo("slug", "Endereço da academia", slug, (v) => { setSlugEditado(true); setSlug(v.toLowerCase()); }, { autoCapitalize: "none" })}
        {campo("nomeDono", "Seu nome completo", nomeDono, setNomeDono, { autoComplete: "name" })}
        {campo("email", "Seu e-mail", email, setEmail, { type: "email", autoComplete: "email" })}
        {campo("telefone", "WhatsApp (opcional)", telefone, setTelefone, { type: "tel", autoComplete: "tel" })}
        {campo("senha", "Senha (mínimo 8 caracteres)", senha, setSenha, { type: "password", autoComplete: "new-password" })}

        <Button type="submit" className="w-full" disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Criar academia
        </Button>
      </form>
    </div>
  );
}
