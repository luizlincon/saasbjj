import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, KeyRound } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { confirmarTrocaDeSenhaFn } from "@/services/troca-senha.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/recuperar-senha")({
  validateSearch: (s: Record<string, unknown>) => ({ t: typeof s["t"] === "string" ? s["t"] : "" }),
  head: () => ({
    meta: [
      { title: "Nova senha — FlowFight Academy" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RecuperarSenhaPage,
});

const senhaSchema = z.string().min(8, "A senha precisa ter ao menos 8 caracteres").max(72);

function RecuperarSenhaPage() {
  const { t } = Route.useSearch();
  const navigate = useNavigate();
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [busy, setBusy] = useState(false);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const ok = senhaSchema.safeParse(senha);
      if (!ok.success) throw new Error(ok.error.issues[0]!.message);
      if (senha !== confirma) throw new Error("As senhas não coincidem.");
      if (/^\d{11}$/.test(senha)) throw new Error("Escolha uma senha diferente do seu CPF.");

      // O token só é gasto aqui, quando a pessoa confirma a nova senha (abrir o link não o consome).
      const { error: eVerif } = await supabase.auth.verifyOtp({ token_hash: t, type: "recovery" });
      if (eVerif) throw new Error("Este link venceu ou já foi usado. Peça um novo na tela de entrada.");
      // Sessão da recuperação aberta: a troca em si é no servidor, com a senha como prova (A3).
      const { data: userData } = await supabase.auth.getUser();
      await confirmarTrocaDeSenhaFn({ data: { novaSenha: ok.data } });
      // A troca pelo servidor encerra todas as sessões: entra de novo com a senha nova.
      const email = userData.user?.email;
      const { error: eEntrar } = email ? await supabase.auth.signInWithPassword({ email, password: ok.data }) : { error: true };
      if (eEntrar) {
        toast.success("Senha atualizada! Entre com a senha nova.");
        navigate({ to: "/auth", replace: true });
        return;
      }

      toast.success("Senha atualizada! Você já está dentro.");
      navigate({ to: "/painel", replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível trocar a senha.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-accent" />
          <h1 className="font-display text-2xl">Criar nova senha</h1>
        </div>
        {!t ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Link incompleto. Peça um novo na tela de entrada, em “Esqueci minha senha”.
          </p>
        ) : (
          <form onSubmit={enviar} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="senha">Nova senha</Label>
              <Input id="senha" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirma">Repita a senha</Label>
              <Input id="confirma" type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} />
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar nova senha"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
