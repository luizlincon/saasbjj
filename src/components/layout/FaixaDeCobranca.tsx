import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";
import { avisoDeCobrancaFn } from "@/services/saas-painel.functions";

const COR = {
  info: "border-border bg-card text-foreground",
  alerta: "border-warning/50 bg-warning/10 text-foreground",
  bloqueio: "border-destructive/50 bg-destructive/10 text-foreground",
} as const;

/** Faixa de cobrança do SaaS no topo do painel da administração (teste grátis, atraso, conta suspensa). */
export function FaixaDeCobranca() {
  const buscar = useServerFn(avisoDeCobrancaFn);
  const { data } = useQuery({ queryKey: ["aviso-de-cobranca"], queryFn: () => buscar(), staleTime: 5 * 60_000, retry: false });
  const aviso = data?.aviso;
  if (!aviso) return null;
  return (
    <div role="status" className={cn("mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm", COR[aviso.nivel])}>
      <span>{aviso.texto}</span>
      <Link to="/assinatura" className="font-semibold underline">
        Ver assinatura
      </Link>
    </div>
  );
}
