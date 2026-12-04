import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useServerFn } from "@tanstack/react-start";
import { solicitarRecuperacaoSenhaFn } from "@/services/recuperacao-senha.functions";
import { Loader2 } from "lucide-react";
import { ChessPattern } from "@/components/xadrez/ChessPattern";
import { FRASES } from "@/lib/funnyMessages";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Progressive BJJ" },
      { name: "description", content: "Acesse sua conta da academia Progressive / Checkmat." },
      { property: "og:title", content: "Entrar — Progressive BJJ" },
      { property: "og:description", content: "Acesse sua conta da academia Progressive / Checkmat." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

type Mode = "login" | "signup" | "reset";

const emailSchema = z.string().trim().email("Informe um e-mail válido").max(255);
const passwordSchema = z.string().min(8, "A senha precisa ter ao menos 8 caracteres").max(72);
const nameSchema = z.string().trim().min(3, "Informe seu nome completo").max(120);

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  // Chegou aqui porque a sessão acabou (e não por abrir o login de propósito): avisa, uma vez.
  const [sessaoExpirou, setSessaoExpirou] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem("sessao-expirada") === "1") {
        sessionStorage.removeItem("sessao-expirada");
        setSessaoExpirou(true);
      }
    } catch {
      /* sem armazenamento */
    }
  }, []);
  const [email, setEmail] = useState("");
  const solicitarRecuperacao = useServerFn(solicitarRecuperacaoSenhaFn);
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) navigate({ to: "/painel", replace: true });
  }, [loading, user, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "reset") {
        // O login não tem servidor de e-mail: o link vai por WhatsApp, para o celular que está no cadastro.
        await solicitarRecuperacao({ data: { identificador: email } });
        toast.success(
          "Se encontrarmos o cadastro, enviamos um link por WhatsApp para o celular cadastrado. Ele vale por 1 hora. Se não chegar, fale com a recepção.",
        );
        setMode("login");
        return;
      }

      const parsedEmail = emailSchema.safeParse(email);
      if (!parsedEmail.success) throw new Error(parsedEmail.error.issues[0]!.message);

      const parsedPassword = passwordSchema.safeParse(password);
      if (!parsedPassword.success) throw new Error(parsedPassword.error.issues[0]!.message);

      if (mode === "signup") {
        const parsedName = nameSchema.safeParse(fullName);
        if (!parsedName.success) throw new Error(parsedName.error.issues[0]!.message);
        const { error } = await supabase.auth.signUp({
          email: parsedEmail.data,
          password: parsedPassword.data,
          options: {
            emailRedirectTo: `${window.location.origin}/painel`,
            data: { full_name: parsedName.data },
          },
        });
        if (error) throw error;
        toast.success("Conta criada! Você já pode continuar.");
        navigate({ to: "/painel" });
        return;
      }

      let { error } = await supabase.auth.signInWithPassword({
        email: parsedEmail.data,
        password: parsedPassword.data,
      });
      // A senha inicial é o CPF só com números. Quem digita com pontos e traço (000.000.000-00) ou com espaço
      // erraria sem saber o porquê: tenta de novo só com os dígitos quando o que foi digitado parece um CPF.
      const soDigitos = parsedPassword.data.replace(/\D/g, "");
      if (error && soDigitos.length === 11 && soDigitos !== parsedPassword.data && /^[\d.\-\s/]+$/.test(parsedPassword.data)) {
        ({ error } = await supabase.auth.signInWithPassword({ email: parsedEmail.data, password: soDigitos }));
      }
      if (error) throw error;
      navigate({ to: "/painel" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Não foi possível concluir.";
      toast.error(
        message === "Invalid login credentials" ? "E-mail ou senha incorretos." : message,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="surface-ink bg-grid relative hidden flex-col justify-between overflow-hidden p-12 lg:flex">
        <ChessPattern perspectiva opacidade={0.1} esmaecerCentro={false} casa={44} />
        <div className="relative z-10"><Logo variant="light" /></div>
        <div className="relative z-10">
          <h1 className="max-w-sm font-display text-5xl leading-tight text-ink-foreground">
            Bem-vindo de volta ao <span className="text-accent">tatame</span>.
          </h1>
          <p className="mt-4 max-w-sm text-sm text-ink-foreground/65">
            Acompanhe presenças, graduação, turmas e financeiro em um só lugar.
          </p>
        </div>
        <p className="eyebrow relative z-10 text-ink-foreground/40">Progressive · Checkmat Brasil</p>
      </div>

      <div className="relative flex items-center justify-center px-5 py-14">
        {/* Celular: tabuleiro em perspectiva só no rodapé, longe dos campos do formulário. */}
        <ChessPattern perspectiva opacidade={0.05} esmaecerCentro={false} className="lg:hidden" />
        <div className="relative z-10 w-full max-w-sm">
          <div className="lg:hidden">
            <Logo />
          </div>

          <h2 className="mt-8 font-display text-3xl lg:mt-0">
            {mode === "login" && "Entrar na sua conta"}
            {mode === "signup" && "Criar conta"}
            {mode === "reset" && "Recuperar senha"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {mode === "reset"
              ? "Enviaremos um link de redefinição por WhatsApp, para o celular cadastrado na academia."
              : "Use o e-mail cadastrado na academia."}
          </p>

          {sessaoExpirou && (
            <p role="status" className="mt-4 rounded-md border border-border bg-card p-3 text-sm">
              <strong className="text-foreground">Sua sessão expirou.</strong>{" "}
              <span className="text-muted-foreground">{FRASES.sessaoExpirada.frases[0]}</span>
            </p>
          )}

          {mode === "login" && (
            <p className="mt-4 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
              <strong className="text-foreground">Primeiro acesso?</strong> Sua conta é criada
              automaticamente após a confirmação do pagamento da matrícula. Entre com o e-mail
              informado na matrícula e use seu CPF (somente números) como senha inicial — depois
              você define uma senha pessoal.
            </p>
          )}

          <form onSubmit={submit} className="mt-8 space-y-4">
            {mode === "signup" && (
              <div className="space-y-2">
                <Label htmlFor="fullName">Nome completo</Label>
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={120}
                  autoComplete="name"
                  required
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">{mode === "reset" ? "E-mail, CPF ou celular cadastrado" : "E-mail"}</Label>
              <Input
                id="email"
                type={mode === "reset" ? "text" : "email"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={255}
                autoComplete={mode === "reset" ? "username" : "email"}
                required
              />
            </div>

            {mode !== "reset" && (
              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={72}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                />
              </div>
            )}

            <Button type="submit" className="w-full" size="lg" disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mode === "login" && "Entrar"}
              {mode === "signup" && "Criar conta"}
              {mode === "reset" && "Enviar link"}
            </Button>
          </form>

          <div className="mt-6 space-y-2 text-sm">
            {mode === "login" && (
              <>
                <button
                  className="inline-flex min-h-11 items-center text-muted-foreground hover:text-accent"
                  onClick={() => setMode("reset")}
                >
                  Esqueci minha senha
                </button>
                <p className="text-muted-foreground">
                  O acesso é criado pela academia. Se ainda não tem, fale com a recepção.
                </p>
              </>
            )}
            {mode !== "login" && (
              <button
                className="inline-flex min-h-11 items-center text-muted-foreground hover:text-accent"
                onClick={() => setMode("login")}
              >
                Voltar para o login
              </button>
            )}
          </div>

          <Link to="/" className="mt-6 inline-flex min-h-11 items-center text-xs text-muted-foreground hover:text-accent">
            ← Voltar para o site
          </Link>
        </div>
      </div>
    </div>
  );
}
