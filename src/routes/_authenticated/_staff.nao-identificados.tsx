import { createFileRoute, Link } from "@tanstack/react-router";
import { ScanFace, Trash2, UserX } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useFoto, useNaoIdentificados } from "@/components/biometrics/useNaoIdentificados";
import { quandoBR, rotuloVezes, type NaoIdentificado } from "@/components/biometrics/nao-identificados";
import { hojeISO } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/_staff/nao-identificados")({
  head: () => ({
    meta: [
      { title: "Não identificados — FlowFight Academy" },
      { name: "description", content: "Rostos que passaram pela câmera sem ser reconhecidos." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NaoIdentificadosPage,
});

function NaoIdentificadosPage() {
  const { lista, descartar, buscarFoto } = useNaoIdentificados();
  const hoje = hojeISO();
  const itens = lista.data?.itens ?? [];
  const horas = lista.data?.retencao_horas ?? 24;

  return (
    <AppShell>
      <PageHeader
        title="Não identificados"
        description={`Rostos que passaram pela câmera sem ser reconhecidos. Ficam guardados por até ${horas} horas e depois são apagados sozinhos.`}
      />

      <div className="mb-6 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
        <p>
          <strong className="text-foreground">É aluno?</strong> Cadastre o rosto pela ficha dele (<Link to="/alunos" className="underline">Alunos</Link>, aba
          Biometria Facial), com boa luz e de frente. <strong className="text-foreground">É visitante ou responsável?</strong> Descarte a foto.
        </p>
      </div>

      {lista.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-64 w-full" />
          ))}
        </div>
      ) : lista.isError ? (
        <EmptyState
          title="Serviço de reconhecimento indisponível"
          description="Não foi possível carregar as fotos agora. Tente de novo em instantes."
        />
      ) : itens.length === 0 ? (
        <EmptyState title="Ninguém sem reconhecer" description="Todos que passaram pela câmera foram reconhecidos (ou ninguém passou ainda)." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Pessoas não identificadas">
          {itens.map((item) => (
            <Cartao
              key={item.id}
              item={item}
              hoje={hoje}
              buscarFoto={buscarFoto}
              descartando={descartar.isPending && descartar.variables === item.id}
              aoDescartar={() =>
                descartar.mutate(item.id, {
                  onSuccess: () => toast.success("Foto descartada."),
                  onError: (e) => toast.error((e as Error).message),
                })
              }
            />
          ))}
        </ul>
      )}
    </AppShell>
  );
}

function Cartao({
  item,
  hoje,
  buscarFoto,
  descartando,
  aoDescartar,
}: {
  item: NaoIdentificado;
  hoje: string;
  buscarFoto: (id: string) => Promise<string>;
  descartando: boolean;
  aoDescartar: () => void;
}) {
  const { url, falhou } = useFoto(item.id, buscarFoto);

  return (
    <li className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex aspect-[4/5] items-center justify-center bg-muted">
        {url ? (
          <img src={url} alt="Rosto de pessoa não identificada" className="h-full w-full object-cover" />
        ) : falhou ? (
          <UserX className="h-10 w-10 text-muted-foreground" aria-label="Foto indisponível" />
        ) : (
          <ScanFace className="h-10 w-10 animate-pulse text-muted-foreground" aria-label="Carregando foto" />
        )}
      </div>
      <div className="space-y-1 p-4">
        <p className="text-sm font-medium">{rotuloVezes(item.vezes)}</p>
        <p className="text-xs text-muted-foreground">Primeira vez {quandoBR(item.primeiro_em, hoje)}</p>
        {item.vezes > 1 && <p className="text-xs text-muted-foreground">Última vez {quandoBR(item.ultimo_em, hoje)}</p>}
        <Button variant="outline" size="sm" className="mt-3 w-full" onClick={aoDescartar} disabled={descartando}>
          <Trash2 className="mr-2 h-4 w-4" /> Descartar
        </Button>
      </div>
    </li>
  );
}
