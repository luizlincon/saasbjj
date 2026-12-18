import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { MeuWhatsApp } from "@/components/perfil/MeuWhatsApp";
import { AtivarNotificacoes } from "@/components/perfil/AtivarNotificacoes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { ROLE_LABEL } from "@/lib/checkmat";
import { adminExists, claimInitialAdmin } from "@/services/roles";

export const Route = createFileRoute("/_authenticated/perfil")({
  head: () => ({
    meta: [
      { title: "Meus dados — FlowFight Academy" },
      { name: "description", content: "Dados da sua conta na FlowFight Academy." },
      { property: "og:title", content: "Meus dados — FlowFight Academy" },
      { property: "og:description", content: "Dados da sua conta na FlowFight Academy." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PerfilPage,
});

function PerfilPage() {
  const { user, roles } = useAuth();
  return (
    <AppShell>
      <PageHeader title="Meus dados" description="Seus dados de acesso ao sistema." />
      <div className="max-w-lg space-y-4 rounded-lg border border-border bg-card p-6">
        <div>
          <p className="eyebrow text-muted-foreground">Nome</p>
          <p className="mt-1 text-sm">{user?.user_metadata?.["full_name"] ?? "—"}</p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">E-mail</p>
          <p className="mt-1 text-sm">{user?.email}</p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">Perfil de acesso</p>
          <p className="mt-1 text-sm">
            {roles.length ? roles.map((r) => ROLE_LABEL[r]).join(" · ") : "Aluno / Responsável"}
          </p>
        </div>
      </div>

      <MeuWhatsApp />

      <AtivarNotificacoes />

      <AdminBootstrapCard />
    </AppShell>
  );
}

/**
 * Ativação única do primeiro administrador. O cartão só existe enquanto não
 * houver nenhum admin, e a concessão depende de um código secreto validado no
 * banco — nunca é um botão público.
 */
function AdminBootstrapCard() {
  const { refreshRoles } = useAuth();
  const qc = useQueryClient();
  const [code, setCode] = useState("");

  const { data: hasAdmin, isLoading } = useQuery({
    queryKey: ["admin-exists"],
    queryFn: adminExists,
  });

  const claim = useMutation({
    mutationFn: () => claimInitialAdmin(code),
    onSuccess: async () => {
      toast.success("Acesso administrativo ativado.");
      setCode("");
      await refreshRoles();
      void qc.invalidateQueries({ queryKey: ["admin-exists"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || hasAdmin !== false) return null;

  return (
    <section className="mt-6 max-w-lg rounded-lg border border-primary/40 bg-card p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-primary" />
        <h2 className="font-display text-xl">Ativar administrador</h2>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Nenhum administrador foi provisionado ainda. Informe o código de ativação entregue à
        direção da academia para assumir o acesso administrativo. Esse código funciona uma única
        vez.
      </p>
      <div className="mt-4 space-y-2">
        <Label htmlFor="code">Código de ativação</Label>
        <Input
          id="code"
          value={code}
          autoComplete="off"
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="PROG-XXXXXXXX-ADM"
        />
      </div>
      <Button
        className="mt-4"
        disabled={code.trim().length < 8 || claim.isPending}
        onClick={() => claim.mutate()}
      >
        Ativar acesso
      </Button>
    </section>
  );
}
