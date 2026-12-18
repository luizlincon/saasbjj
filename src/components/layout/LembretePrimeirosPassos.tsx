import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Rocket } from "lucide-react";
import { progressoDoOnboardingFn } from "@/services/onboarding.functions";

/** Lembrete no topo do painel da administração enquanto faltam os passos essenciais da academia nova. */
export function LembretePrimeirosPassos() {
  const buscar = useServerFn(progressoDoOnboardingFn);
  const { data } = useQuery({ queryKey: ["onboarding", "lembrete"], queryFn: () => buscar({ data: { incluirWhatsApp: false } }), staleTime: 2 * 60_000, retry: false });
  const p = data?.progresso;
  if (!p || p.essencialConcluido) return null;
  return (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
      <span className="flex items-center gap-2">
        <Rocket className="h-4 w-4 text-primary" aria-hidden />
        <span>
          Primeiros passos: <strong>{p.feitos} de {p.total}</strong> feitos.{p.proximo ? ` Próximo: ${p.proximo.titulo}.` : ""}
        </span>
      </span>
      <Link to="/primeiros-passos" className="font-semibold underline">
        Continuar configuração
      </Link>
    </div>
  );
}
