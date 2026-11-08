import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { gerarParcelasDaCotaFn } from "@/services/consorcio/financeiro.functions";
import { maskCPF } from "@/lib/format";
import { proximaCotaLivre } from "@/lib/consorcio/regras";

export interface GrupoParaAdesao {
  id: string;
  code: string;
  name: string;
  status: string;
  max_members: number | null;
  /** Cotas já ocupadas por participantes ativos. */
  ocupadas: number[];
}

interface AlunoBusca {
  id: string;
  full_name: string;
  cpf: string | null;
  phone: string | null;
  is_minor: boolean;
  guardian_students: { guardian_id: string; is_payer: boolean; guardians: { full_name: string; cpf: string | null } | null }[];
}

export interface ParticipanteEditavel {
  id: string;
  group_id: string;
  quota_number: number;
  kimono_model: string | null;
  kimono_size: string | null;
  kimono_color: string | null;
  status: string;
  notes: string | null;
  studentName: string;
}

const TAMANHOS = ["A0", "A1", "A2", "A3", "A4", "A5", "M0", "M1", "M2", "M3", "F1", "F2", "F3", "Infantil 4", "Infantil 6", "Infantil 8", "Infantil 10", "Infantil 12"];

/** Adesão de um aluno JÁ cadastrado a um grupo (nunca cria aluno novo) ou edição dos dados do kimono. */
export function ParticipanteDialog({
  aberto,
  onFechar,
  grupos,
  participante,
  grupoInicial,
}: {
  aberto: boolean;
  onFechar: () => void;
  grupos: GrupoParaAdesao[];
  participante: ParticipanteEditavel | null;
  grupoInicial?: string | undefined;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [aceitou, setAceitou] = useState(false);
  const gerarParcelas = useServerFn(gerarParcelasDaCotaFn);
  const [grupoId, setGrupoId] = useState("");
  const [busca, setBusca] = useState("");
  const [aluno, setAluno] = useState<AlunoBusca | null>(null);
  const [cota, setCota] = useState("");
  const [modelo, setModelo] = useState("");
  const [tamanho, setTamanho] = useState("");
  const [cor, setCor] = useState("");
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);

  const editando = !!participante;
  const abertos = useMemo(() => grupos.filter((g) => g.status !== "encerrado" && g.status !== "suspenso"), [grupos]);
  const grupo = grupos.find((g) => g.id === grupoId) ?? null;
  const { data: regulamento, isLoading: carregandoRegulamento } = useQuery({
    queryKey: ["consorcio-regulamento", grupoId],
    enabled: !!grupoId && !participante,
    queryFn: async () => {
      const { data, error } = await supabase.from("consortium_groups").select("rules_notes").eq("id", grupoId).single();
      if (error) throw error;
      return (data?.rules_notes ?? "").trim();
    },
  });

  useEffect(() => {
    if (!aberto) return;
    setGrupoId(participante?.group_id ?? grupoInicial ?? abertos[0]?.id ?? "");
    setBusca("");
    setAluno(null);
    setCota(participante ? String(participante.quota_number) : "");
    setModelo(participante?.kimono_model ?? "Kimono Progressive");
    setTamanho(participante?.kimono_size ?? "");
    setCor(participante?.kimono_color ?? "");
    setObs(participante?.notes ?? "");
    setAceitou(false);
  }, [aberto, participante, grupoInicial, abertos]);

  // Cota sugerida: a primeira livre do grupo escolhido.
  useEffect(() => {
    if (editando || !grupo) return;
    const livre = proximaCotaLivre(grupo.ocupadas, grupo.max_members);
    setCota(livre ? String(livre) : "");
  }, [grupo, editando]);

  const termo = busca.trim();
  const { data: resultados, isFetching } = useQuery({
    queryKey: ["consorcio-busca-aluno", termo],
    enabled: aberto && !editando && !aluno && termo.length >= 2,
    queryFn: async () => {
      const digitos = termo.replace(/\D/g, "");
      const filtro = digitos.length >= 3 ? `full_name.ilike.%${termo}%,cpf.ilike.%${digitos}%` : `full_name.ilike.%${termo}%`;
      const { data, error } = await supabase
        .from("students")
        .select("id, full_name, cpf, phone, is_minor, guardian_students(guardian_id, is_payer, guardians(full_name, cpf))")
        .or(filtro)
        .order("full_name")
        .limit(8);
      if (error) throw error;
      return data as unknown as AlunoBusca[];
    },
  });

  const pagador = aluno?.guardian_students.find((g) => g.is_payer) ?? aluno?.guardian_students[0] ?? null;

  const salvar = async () => {
    if (!editando && (!grupo || !aluno)) return void toast.error("Escolha o grupo e o aluno.");
    const nCota = Number(cota);
    if (!Number.isInteger(nCota) || nCota < 1) return void toast.error("Informe o número da cota.");
    if (!editando && grupo) {
      if (grupo.max_members !== null && nCota > grupo.max_members) return void toast.error(`O grupo só tem ${grupo.max_members} cotas.`);
      if (grupo.ocupadas.includes(nCota)) return void toast.error(`A cota ${nCota} já está ocupada.`);
    }
    if (aluno?.is_minor && !pagador) return void toast.error("Aluno menor sem responsável cadastrado: cadastre o responsável antes.");
    if (!participante) {
      if (!regulamento) return void toast.error("Este grupo ainda não tem regulamento. Preencha em Grupos (botão Gerar regulamento-base).");
      if (!aceitou) return void toast.error("Confirme que o participante recebeu e aceitou o regulamento.");
    }

    setSalvando(true);
    try {
      const dadosKimono = {
        kimono_model: modelo.trim() || null,
        kimono_size: tamanho.trim() || null,
        kimono_color: cor.trim() || null,
        notes: obs.trim() || null,
      };
      if (participante) {
        const { error } = await supabase
          .from("consortium_members")
          .update(dadosKimono)
          .eq("id", participante.id);
        if (error) throw error;
      } else {
        const { data: criado, error } = await supabase
          .from("consortium_members")
          .insert({
            group_id: grupo!.id,
            student_id: aluno!.id,
            payer_guardian_id: aluno!.is_minor ? (pagador?.guardian_id ?? null) : null,
            quota_number: nCota,
            ...dadosKimono,
            regulation_accepted_at: new Date().toISOString(),
            regulation_accepted_by: user?.id ?? null,
            regulation_text: regulamento ?? null,
          })
          .select("id")
          .single();
        if (error) throw error;
        // As parcelas nascem junto com a cota (separadas das mensalidades). Se falhar, a cota fica e o Financeiro gera depois.
        try {
          await gerarParcelas({ data: { memberId: criado.id } });
        } catch {
          toast.warning("Participante criado, mas as parcelas não foram geradas. Gere em Financeiro.");
        }
      }
      toast.success(participante ? "Participante atualizado." : "Participante adicionado ao grupo.");
      void qc.invalidateQueries({ queryKey: ["consorcio-participantes"] });
      void qc.invalidateQueries({ queryKey: ["consorcio-grupos"] });
      onFechar();
    } catch (e) {
      const msg = (e as { message?: string })?.message ?? "";
      toast.error(
        msg.includes("consortium_members_cota_uidx")
            ? "Essa cota acabou de ser ocupada. Escolha outra."
            : msg || "Não foi possível salvar.",
      );
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{editando ? `Cota ${participante!.quota_number} · ${participante!.studentName}` : "Novo participante"}</DialogTitle>
          <DialogDescription>
            {editando
              ? "Atualize o kimono ou a situação do participante."
              : "Busque o aluno já cadastrado. Ele pode ter mais de uma cota. Aluno menor é cobrado no nome do responsável."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 text-sm">
          {!editando && (
            <>
              <label className="grid gap-1.5">
                <span className="font-medium">Grupo</span>
                <select
                  className="h-10 rounded-md border border-border bg-background px-3"
                  value={grupoId}
                  onChange={(e) => setGrupoId(e.target.value)}
                >
                  {abertos.length === 0 && <option value="">Crie um grupo primeiro</option>}
                  {abertos.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.code} · {g.name} ({g.ocupadas.length}{g.max_members === null ? " cotas" : `/${g.max_members}`})
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid gap-1.5">
                <span className="font-medium">Aluno</span>
                {aluno ? (
                  <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold">
                        <UserRound className="h-4 w-4 shrink-0" />
                        <span className="truncate">{aluno.full_name}</span>
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {aluno.is_minor
                          ? pagador?.guardians
                            ? `Responsável: ${pagador.guardians.full_name}${pagador.guardians.cpf ? ` · CPF ${maskCPF(pagador.guardians.cpf)}` : ""}`
                            : "Menor sem responsável cadastrado"
                          : aluno.cpf
                            ? `CPF ${maskCPF(aluno.cpf)}`
                            : "Sem CPF cadastrado (necessário para gerar a cobrança)"}
                      </p>
                    </div>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => setAluno(null)} aria-label="Trocar aluno">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input className="pl-9" placeholder="Nome ou CPF do aluno" value={busca} onChange={(e) => setBusca(e.target.value)} />
                    </div>
                    {termo.length >= 2 && (
                      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                        {isFetching && <li className="px-3 py-2 text-muted-foreground">Buscando…</li>}
                        {!isFetching && !resultados?.length && <li className="px-3 py-2 text-muted-foreground">Nenhum aluno encontrado.</li>}
                        {resultados?.map((a) => (
                          <li key={a.id}>
                            <button type="button" className="w-full px-3 py-2 text-left hover:bg-muted/40" onClick={() => setAluno(a)}>
                              <span className="font-medium">{a.full_name}</span>
                              {a.is_minor && <span className="ml-2 text-xs text-muted-foreground">menor</span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            </>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1.5">
              <span className="font-medium">Nº da cota</span>
              <Input inputMode="numeric" disabled={editando} value={cota} onChange={(e) => setCota(e.target.value)} />
            </label>
            <label className="grid gap-1.5 sm:col-span-2">
              <span className="font-medium">Modelo do kimono</span>
              <Input value={modelo} onChange={(e) => setModelo(e.target.value)} />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5">
              <span className="font-medium">Tamanho</span>
              <Input list="tamanhos-kimono" value={tamanho} onChange={(e) => setTamanho(e.target.value)} placeholder="A2" />
              <datalist id="tamanhos-kimono">
                {TAMANHOS.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </label>
            <label className="grid gap-1.5">
              <span className="font-medium">Cor</span>
              <Input value={cor} onChange={(e) => setCor(e.target.value)} placeholder="Branco, preto, azul…" />
            </label>
          </div>

          {editando && (
            <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              A situação da cota muda sozinha: vira <strong>Quitado</strong> quando a última parcela é paga e <strong>Desistente</strong> pelo botão
              "Registrar desistência" na lista (que cancela as parcelas e calcula a devolução).
            </p>
          )}

          {!editando && grupo && (
            <div className="grid gap-2 rounded-lg border border-border bg-muted/20 p-3">
              <span className="text-sm font-medium">Regulamento do grupo</span>
              {carregandoRegulamento ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : regulamento ? (
                <>
                  <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-md bg-background p-3 font-sans text-xs leading-relaxed text-muted-foreground">
                    {regulamento}
                  </pre>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1" checked={aceitou} onChange={(e) => setAceitou(e.target.checked)} />
                    <span>O participante (ou o responsável) recebeu o regulamento acima e aceitou.</span>
                  </label>
                </>
              ) : (
                <p className="text-xs text-destructive">
                  Este grupo ainda não tem regulamento. Preencha em Grupos (botão "Gerar regulamento-base") antes de adicionar participantes.
                </p>
              )}
            </div>
          )}

          <label className="grid gap-1.5">
            <span className="font-medium">Observações</span>
            <Textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando || (!editando && (!aluno || !grupo))}>
            {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {editando ? "Salvar" : "Adicionar ao grupo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
