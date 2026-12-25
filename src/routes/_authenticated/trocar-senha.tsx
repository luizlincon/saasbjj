import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { confirmarTrocaDeSenhaFn } from "@/services/troca-senha.functions";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/trocar-senha")({
  head: () => ({
    meta: [
      { title: "Definir nova senha — FlowFight Academy" },
      { name: "description", content: "Defina sua senha pessoal para acessar o painel da academia." },
      { property: "og:title", content: "Definir nova senha — FlowFight Academy" },
      { property: "og:description", content: "Defina sua senha pessoal para acessar o painel da academia." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TrocarSenhaPage,
});

const passwordSchema = z.string().min(8, "A senha precisa ter ao menos 8 caracteres").max(72);

function TrocarSenhaPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const parsed = passwordSchema.safeParse(password);
      if (!parsed.success) throw new Error(parsed.error.issues[0]!.message);
      if (password !== confirm) throw new Error("As senhas não coincidem.");
      if (/^\d{11}$/.test(password)) throw new Error("Escolha uma senha diferente do seu CPF.");

      // A troca acontece no servidor com a senha como prova; só então a flag cai (A3).
      const { data: userData } = await supabase.auth.getUser();
      await confirmarTrocaDeSenhaFn({ data: { novaSenha: parsed.data } });
      // A troca pelo servidor encerra todas as sessões: entra de novo com a senha nova.
      if (userData.user?.email) {
        const { error } = await supabase.auth.signInWithPassword({ email: userData.user.email, password: parsed.data });
        if (error) throw new Error("Senha atualizada. Saia e entre de novo com a senha nova.");
      }
      if (userData.user) {
        // O AppShell guarda esta consulta em cache. Sem atualizar, ele ainda acha que a troca é obrigatória e manda a
        // pessoa de volta para esta tela, mesmo com a senha já trocada.
        qc.setQueryData(["must-change-password", userData.user.id], false);
      }

      toast.success("Senha atualizada! Bem-vindo à FlowFight.");
      navigate({ to: "/painel", replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível atualizar a senha.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-5 py-14">
      <div className="w-full max-w-sm">
        <Logo />
        <h1 className="mt-8 font-display text-3xl">Crie sua senha pessoal</h1>
        <p className="mt-2 flex items-start gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          Por segurança, sua senha inicial precisa ser trocada antes do primeiro acesso ao painel.
        </p>

        <form onSubmit={submit} className="mt-8 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="new-password">Nova senha</Label>
            <Input
              id="new-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={72}
              autoComplete="new-password"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-password">Confirmar nova senha</Label>
            <Input
              id="confirm-password"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              maxLength={72}
              autoComplete="new-password"
              required
            />
          </div>
          <Button type="submit" className="w-full" size="lg" disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar e entrar
          </Button>
        </form>
      </div>
    </div>
  );
}
