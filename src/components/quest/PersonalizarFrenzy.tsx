import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Shirt } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Belt } from "@/lib/checkmat";
import { ROTULO_SLOT, SLOTS, type Slot } from "@/lib/quest-baus";
import { ROTULO_RARIDADE } from "@/lib/quest-medalhas";
import { alternarEquipado, type Equipados } from "@/lib/quest-visual";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import { desequiparSlotFn, equiparItemFn } from "@/services/quest-visual.functions";
import { FrenzyPersonalizado } from "./FrenzyPersonalizado";
import { MedalhaEmblema } from "./MedalhaEmblema";
import { vestidoDe } from "./visual-do-aluno";
import { tocarSom } from "./som";

/**
 * "Personalizar": o aluno veste o Flowzinho com os itens que ganhou nos baús, com prévia ao vivo. Cada toque salva na hora (e desfaz com aviso se
 * falhar). Só dá para equipar o que ele tem (o banco confere de novo). Os itens são enfeite: nunca mudam a faixa nem os graus do Gorila,
 * que vêm sempre da graduação real.
 */
export function PersonalizarFrenzy({ aluno }: { aluno: QuestDoAluno }) {
  const r = aluno.recompensas;
  const qc = useQueryClient();
  const equipar = useServerFn(equiparItemFn);
  const desequipar = useServerFn(desequiparSlotFn);
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<Equipados>(r?.equipados ?? {});
  const [aba, setAba] = useState<Slot | null>(null);

  // Ao abrir (ou quando chegam dados novos do servidor sem troca em andamento), o rascunho volta a ser o que está salvo.
  const salvo = JSON.stringify(r?.equipados ?? {});
  useEffect(() => {
    setRascunho(JSON.parse(salvo) as Equipados);
  }, [salvo, aberto]);

  const atualizar = () => qc.invalidateQueries({ queryKey: ["checkmat-quest"] });
  const trocar = useMutation({
    mutationFn: async (a: { tipo: "equipar"; itemId: string } | { tipo: "tirar"; slot: Slot }) => {
      const res =
        a.tipo === "equipar"
          ? await equipar({ data: { studentId: aluno.studentId, itemId: a.itemId } })
          : await desequipar({ data: { studentId: aluno.studentId, slot: a.slot } });
      if (!res.ok)
        throw new Error(
          res.motivo === "nao_possui"
            ? "Você ainda não tem esse item."
            : "Não foi possível mudar agora.",
        );
    },
    onSettled: () => void atualizar(),
  });

  if (!r || !r.podePersonalizar) return null;
  const slots = SLOTS.filter((s) => r.colecao.some((i) => i.slot === s));
  const abaAtual: Slot = aba && slots.includes(aba) ? aba : (slots[0] ?? "chapeu");
  const doTipo = r.colecao.filter((i) => i.slot === abaAtual);

  const tocar = (item: (typeof r.colecao)[number]) => {
    if (!item.obtido || trocar.isPending) return;
    const antes = rascunho;
    const depois = alternarEquipado(antes, item);
    setRascunho(depois);
    tocarSom("equipar");
    trocar.mutate(
      depois[item.slot] === item.id
        ? { tipo: "equipar", itemId: item.id }
        : { tipo: "tirar", slot: item.slot },
      {
        onError: (e: Error) => {
          setRascunho(antes);
          toast.error(e.message || "Não foi possível salvar. Tente de novo.");
        },
      },
    );
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-3 min-h-11 w-full md:min-h-0"
        onClick={() => setAberto(true)}
      >
        <Shirt className="mr-1.5 h-4 w-4" aria-hidden />
        Personalizar
      </Button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Personalizar o Flowzinho</DialogTitle>
            <DialogDescription>
              Escolha o que o Flowzinho veste. Os itens são só enfeite: eles não mudam a sua faixa nem
              os seus graus.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-[11rem_1fr]">
            <div className="mx-auto w-40 sm:w-full">
              <FrenzyPersonalizado
                faixa={aluno.faixa as Belt}
                grau={aluno.grau}
                itens={vestidoDe(r, rascunho)}
              />
            </div>

            <div className="min-w-0">
              <div role="tablist" aria-label="Tipo de item" className="flex flex-wrap gap-1.5">
                {slots.map((s) => {
                  const total = r.colecao.filter((i) => i.slot === s);
                  return (
                    <button
                      key={s}
                      type="button"
                      role="tab"
                      aria-selected={s === abaAtual}
                      onClick={() => setAba(s)}
                      className={`min-h-11 rounded-md border px-3 py-1.5 text-xs md:min-h-0 md:px-2.5 ${s === abaAtual ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`}
                    >
                      {ROTULO_SLOT[s]}{" "}
                      <span className="num">
                        {total.filter((i) => i.obtido).length}/{total.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              <ul className="mt-3 grid grid-cols-2 gap-2">
                {doTipo.map((i) => {
                  const vestido = rascunho[i.slot] === i.id;
                  return (
                    <li key={i.id}>
                      <button
                        type="button"
                        disabled={!i.obtido || trocar.isPending}
                        aria-pressed={vestido}
                        onClick={() => tocar(i)}
                        className={`flex min-h-14 w-full items-center gap-2 rounded-lg border p-2 text-left ${vestido ? "border-[#B99A5B] bg-[#B99A5B]/10" : i.obtido ? "border-border bg-background/60 hover:bg-muted" : "border-dashed border-border bg-background/30"} disabled:cursor-not-allowed`}
                      >
                        <MedalhaEmblema
                          icone={i.icone}
                          imagem={i.imagem}
                          raridade={i.raridade}
                          conquistada={i.obtido}
                          tamanho="sm"
                        />
                        <span className="min-w-0">
                          <span
                            className={`block truncate text-xs font-semibold ${i.obtido ? "" : "text-muted-foreground"}`}
                          >
                            {i.nome}
                          </span>
                          <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">
                            {vestido
                              ? "Vestido · toque para tirar"
                              : i.obtido
                                ? ROTULO_RARIDADE[i.raridade]
                                : "Ganhe em um baú"}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {Object.keys(rascunho).length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3 min-h-11 md:min-h-0"
                  disabled={trocar.isPending}
                  onClick={async () => {
                    const antes = rascunho;
                    setRascunho({});
                    try {
                      for (const slot of Object.keys(antes) as Slot[])
                        await trocar.mutateAsync({ tipo: "tirar", slot });
                    } catch {
                      setRascunho(antes);
                      toast.error("Não foi possível tirar tudo. Tente de novo.");
                    }
                  }}
                >
                  Tirar tudo
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
