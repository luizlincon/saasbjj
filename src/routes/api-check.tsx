import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { checkSecrets } from "@/services/secret-check.functions";
import { useQuery } from "@tanstack/react-query";

export const Route = createFileRoute("/api-check")({
  component: ApiCheckPage,
});

function ApiCheckPage() {
  const getSecrets = useServerFn(checkSecrets);
  const { data, isLoading } = useQuery({
    queryKey: ["secrets-check"],
    queryFn: () => getSecrets(),
  });

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-4">Relatório Técnico - Asaas Produção</h1>
      {isLoading ? (
        <p>Carregando...</p>
      ) : (
        <pre className="bg-slate-100 p-4 rounded text-sm">
          {JSON.stringify(data, null, 2)}
        </pre>
      )}
    </div>
  );
}
