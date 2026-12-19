import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { academiaAtualFn, salvarMarcaFn } from "@/services/academia.functions";

/** Nome, logo e cor da academia: aparecem no topo do painel e nas páginas públicas dela. */
export function MarcaDaAcademia() {
  const queryClient = useQueryClient();
  const ler = useServerFn(academiaAtualFn);
  const salvar = useServerFn(salvarMarcaFn);
  const { data, isLoading } = useQuery({ queryKey: ["academia-atual"], queryFn: () => ler() });
  const [nome, setNome] = useState("");
  const [logo, setLogo] = useState("");
  const [cor, setCor] = useState("");
  useEffect(() => {
    if (data) {
      setNome(data.nome);
      setLogo(data.logoUrl ?? "");
      setCor(data.corPrimaria ?? "");
    }
  }, [data]);

  const gravar = useMutation({
    mutationFn: () => salvar({ data: { nome, logoUrl: logo, corPrimaria: cor } }),
    onSuccess: () => {
      toast.success("Marca salva.");
      void queryClient.invalidateQueries({ queryKey: ["academia-atual"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || !data) return <Skeleton className="h-48 w-full" />;
  return (
    <form
      className="max-w-2xl space-y-4 rounded-lg border border-border bg-card p-6"
      onSubmit={(e) => {
        e.preventDefault();
        gravar.mutate();
      }}
    >
      <div>
        <h2 className="text-lg">Marca da academia</h2>
        <p className="mt-1 text-sm text-muted-foreground">Nome, logo (endereço https://) e cor principal (#RRGGBB).</p>
      </div>
      <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome da academia" />
      <Input value={logo} onChange={(e) => setLogo(e.target.value)} placeholder="https://.../logo.png (opcional)" />
      <div className="flex items-center gap-3">
        <Input value={cor} onChange={(e) => setCor(e.target.value)} placeholder="#b91c1c (opcional)" className="max-w-[10rem]" />
        {/^#[0-9a-fA-F]{6}$/.test(cor) && <span className="h-8 w-8 rounded-md border border-border" style={{ backgroundColor: cor }} aria-hidden />}
      </div>
      <Button type="submit" disabled={gravar.isPending || nome.trim().length < 3}>
        {gravar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
      </Button>
    </form>
  );
}
