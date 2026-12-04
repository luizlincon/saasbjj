import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { maskPhone } from "@/lib/format";
import { normalizarTelefone } from "@/lib/whatsapp";
import { atualizarMeuTelefoneFn } from "@/services/aluno-area.functions";

/**
 * Troca do próprio WhatsApp (os avisos de cobrança e o link de redefinição de senha vão para ele). Só aparece para quem
 * tem cadastro de aluno ou de responsável; o servidor decide qual linha mudar pelo login, nunca pelo que o navegador envia.
 */
export function MeuWhatsApp() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const salvar = useServerFn(atualizarMeuTelefoneFn);
  const [valor, setValor] = useState("");

  const { data: atual, isPending } = useQuery({
    queryKey: ["meu-whatsapp", user?.id],
    enabled: !!user?.id,
    queryFn: async (): Promise<{ existe: boolean; telefone: string }> => {
      const [aluno, resp] = await Promise.all([
        supabase.from("students").select("phone").eq("user_id", user!.id),
        supabase.from("guardians").select("phone").eq("user_id", user!.id),
      ]);
      if (aluno.error) throw aluno.error;
      if (resp.error) throw resp.error;
      const linhas = [...(aluno.data ?? []), ...(resp.data ?? [])];
      return { existe: linhas.length > 0, telefone: linhas.find((l) => l.phone)?.phone ?? "" };
    },
  });

  useEffect(() => {
    if (atual) setValor(atual.telefone);
  }, [atual]);

  const trocar = useMutation({
    mutationFn: () => salvar({ data: { telefone: valor } }),
    onSuccess: (r) => {
      setValor(r.telefone);
      toast.success("WhatsApp atualizado.");
      void qc.invalidateQueries({ queryKey: ["meu-whatsapp"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar agora."),
  });

  if (isPending || !atual?.existe) return null;

  const valido = normalizarTelefone(valor) !== null;
  const igual = normalizarTelefone(valor) !== null && normalizarTelefone(valor) === normalizarTelefone(atual.telefone);

  return (
    <section className="mt-6 max-w-lg rounded-lg border border-border bg-card p-6">
      <h2 className="font-display text-xl">Meu WhatsApp</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        É para este número que enviamos avisos da academia e o link para redefinir a senha. Mantenha sempre atualizado.
      </p>
      <form
        className="mt-4 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valido && !igual && !trocar.isPending) trocar.mutate();
        }}
      >
        <Label htmlFor="meu-whatsapp">Celular com DDD</Label>
        <Input
          id="meu-whatsapp"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={valor}
          onChange={(e) => setValor(maskPhone(e.target.value))}
          placeholder="(11) 91234-5678"
        />
        {valor && !valido && <p className="text-xs text-destructive">Informe DDD e número do celular.</p>}
        <Button type="submit" className="mt-2" disabled={!valido || igual || trocar.isPending}>
          {trocar.isPending ? "Salvando..." : "Salvar WhatsApp"}
        </Button>
      </form>
    </section>
  );
}
