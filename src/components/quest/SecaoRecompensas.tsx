import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Gift } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ROTULO_SLOT, SLOTS } from "@/lib/quest-baus";
import { ROTULO_RARIDADE, type Raridade } from "@/lib/quest-medalhas";
import { abrirBauFn, revelarBauFn } from "@/services/quest-baus.functions";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import type { ItemRevelado } from "@/services/quest-baus.server";
import { BauIcone } from "./BauIcone";
import { MedalhaEmblema } from "./MedalhaEmblema";
import { tocarSom } from "./som";
import { texto } from "@/lib/quest-textos";

const LARANJA = "#FF7A1A";
const CORES = ["#FF7A1A", "#FF9A4D", "#EAB308", "#16A34A", "#1D4ED8", "#F7F3EA"];
const CONFETES = Array.from({ length: 28 }, (_, i) => ({
  esquerda: `${(i * 37) % 100}%`,
  atraso: `${(i % 7) * 0.12}s`,
  duracao: `${2.2 + (i % 5) * 0.3}s`,
  cor: CORES[i % CORES.length]!,
}));
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

interface Revelacao {
  bauId: string;
  categoria: string;
  raridade: Raridade;
  item: ItemRevelado | null;
  gasConsolo: number;
}

const reduzMovimento = () =>
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * "Recompensas": os baús do aluno (liberados por marcos de GÁS, que NÃO se gastam), a próxima meta e a coleção de itens cosméticos.
 * Abrir é decidido no servidor (sorteio e entrega atômicos); aqui só se mostra a animação. Falha de conexão nunca perde o item:
 * se a resposta se perder, o baú volta como "pendente de revelar" na próxima carga. Itens não alteram faixa, grau nem graduação.
 */
export function SecaoRecompensas({ aluno }: { aluno: QuestDoAluno }) {
  const r = aluno.recompensas;
  const qc = useQueryClient();
  const abrir = useServerFn(abrirBauFn);
  const revelar = useServerFn(revelarBauFn);
  const [cena, setCena] = useState<
    | { tipo: "abrindo"; categoria: string; raridade: Raridade }
    | { tipo: "revelar"; dados: Revelacao }
    | null
  >(null);
  const vistos = useRef(new Set<string>());
  const kids = aluno.tipo === "kids";

  const atualizar = () => qc.invalidateQueries({ queryKey: ["checkmat-quest"] });

  const abrindo = useMutation({
    mutationFn: async (bauId: string) => {
      const [res] = await Promise.all([
        abrir({ data: { bauId } }),
        esperar(reduzMovimento() ? 0 : 1300),
      ]);
      return { res, bauId };
    },
    onSuccess: ({ res, bauId }) => {
      if (!res.ok) {
        toast.error("Não encontrei esse baú. Atualize a página.");
        setCena(null);
        void atualizar();
        return;
      }
      vistos.current.add(bauId);
      tocarSom("bau_revelado");
      setCena({
        tipo: "revelar",
        dados: {
          bauId,
          categoria: res.categoria,
          raridade: res.raridade,
          item: res.item,
          gasConsolo: res.gasConsolo,
        },
      });
      void atualizar();
    },
    onError: () => {
      toast.error("Não foi possível abrir agora. O seu baú continua guardado.");
      setCena(null);
      void atualizar();
    },
  });

  // Resposta perdida numa abertura anterior: o item já está na coleção, falta só mostrar a revelação.
  const pendente = r?.pendentes.find((p) => !vistos.current.has(p.bauId));
  useEffect(() => {
    if (!pendente || cena) return;
    vistos.current.add(pendente.bauId);
    tocarSom("bau_revelado");
    setCena({ tipo: "revelar", dados: pendente });
  }, [pendente, cena]);

  const fechar = () => {
    if (cena?.tipo === "revelar")
      void revelar({ data: { bauId: cena.dados.bauId } }).then(atualizar, () => undefined);
    setCena(null);
  };

  if (!r) return null;
  const porSlot = SLOTS.map((slot) => ({
    slot,
    itens: r.colecao.filter((i) => i.slot === slot),
  })).filter((g) => g.itens.length > 0);

  return (
    <section
      className="rounded-xl border border-border bg-card p-4"
      aria-labelledby={`recompensas-${aluno.studentId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gift className="h-4 w-4 text-[#FF7A1A]" aria-hidden />
          <h2 id={`recompensas-${aluno.studentId}`} className="font-display text-lg">
            Recompensas
          </h2>
        </div>
        <p className="num text-sm text-muted-foreground">
          <strong className="text-foreground">{r.obtidos}</strong> de {r.totalItens} itens
        </p>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {texto("recompensasIntro", aluno.tipo)}
      </p>

      <h3 className="mt-4 text-sm font-semibold">Meus baús</h3>
      {r.baus.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">
          Nenhum baú para abrir agora. Continue treinando!
        </p>
      ) : (
        <ul className="mt-2 grid gap-3 sm:grid-cols-2">
          {r.baus.map((b) => (
            <li
              key={b.id}
              className={`flex items-center gap-3 rounded-lg border border-border bg-background/60 p-3 ${b.novo ? "quest-pop border-[#FF7A1A]/70" : ""}`}
            >
              <BauIcone raridade={b.raridade} className="h-14 w-16 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{b.categoria}</p>
                <p className="text-xs text-muted-foreground">
                  {b.origem === "manual"
                    ? "Presente da FlowFight"
                    : `Liberado em ${dataBR(b.liberadoEm)}`}
                </p>
              </div>
              <Button
                size="sm"
                className="min-h-11 px-5 md:min-h-0"
                disabled={abrindo.isPending}
                onClick={() => {
                  setCena({ tipo: "abrindo", categoria: b.categoria, raridade: b.raridade });
                  tocarSom("bau_abrindo");
                  abrindo.mutate(b.id);
                }}
              >
                Abrir
              </Button>
            </li>
          ))}
        </ul>
      )}

      {r.proximos.length > 0 && (
        <ul className="mt-3 space-y-2">
          {r.proximos.map((p) => (
            <li key={p.categoriaId}>
              <p className="text-xs text-muted-foreground">
                {p.cheio ? (
                  <>
                    <strong className="text-foreground">{p.categoria}</strong>: você já tem baús
                    guardados. Abra um para liberar o próximo!
                  </>
                ) : (
                  <>
                    Faltam <strong className="num text-foreground">{p.faltam}</strong> GÁS para o
                    próximo <strong className="text-foreground">{p.categoria}</strong>
                  </>
                )}
              </p>
              <div
                role="progressbar"
                aria-label={`Progresso para o próximo ${p.categoria}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={p.percentual}
                className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none"
                  style={{
                    width: `${p.percentual}%`,
                    background: `linear-gradient(90deg, ${LARANJA}, #FF9A4D)`,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-5 text-sm font-semibold">Minha coleção</h3>
      <div className="mt-2 space-y-4">
        {porSlot.map((g) => (
          <div key={g.slot}>
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
              {ROTULO_SLOT[g.slot]}
            </p>
            <ul className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {g.itens.map((i) => (
                <li
                  key={i.id}
                  className={`flex items-center gap-2 rounded-lg border p-2 ${i.obtido ? "border-border bg-background/60" : "border-dashed border-border bg-background/30"}`}
                >
                  <MedalhaEmblema
                    icone={i.icone}
                    imagem={i.imagem}
                    raridade={i.raridade}
                    conquistada={i.obtido}
                    tamanho="sm"
                  />
                  <div className="min-w-0">
                    <p
                      className={`truncate text-xs font-semibold ${i.obtido ? "" : "text-muted-foreground"}`}
                    >
                      {i.nome}
                    </p>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      {i.naoRevelado ? "Novo!" : ROTULO_RARIDADE[i.raridade]}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Em breve você poderá equipar os itens no Flowzinho.
      </p>

      {r.historico.length > 0 && (
        <details className="mt-4 rounded-lg border border-border bg-background/60 p-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold md:min-h-0">
            Baús abertos ({r.historico.length})
          </summary>
          <ul className="mt-2 space-y-1.5">
            {r.historico.map((h, i) => (
              <li
                key={`${h.data}-${i}`}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="min-w-0 truncate">
                  {h.categoria}{" "}
                  <span className="text-muted-foreground">
                    · {h.item ?? `+${h.gasConsolo} GÁS`}
                  </span>
                </span>
                <span className="num shrink-0 text-xs text-muted-foreground">{dataBR(h.data)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {cena && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={cena.tipo === "abrindo" ? "Abrindo o baú" : "Recompensa do baú"}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          {cena.tipo === "revelar" && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
              {CONFETES.map((c, i) => (
                <span
                  key={i}
                  className="quest-confete"
                  style={{
                    left: c.esquerda,
                    animationDelay: c.atraso,
                    animationDuration: c.duracao,
                    background: c.cor,
                  }}
                />
              ))}
            </div>
          )}
          <motion.div
            key={cena.tipo}
            initial={{ opacity: 0, scale: 0.82, y: 22 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 20 }}
            className="relative w-full max-w-sm rounded-2xl border border-[#FF7A1A]/60 bg-card p-6 text-center shadow-2xl"
          >
            {cena.tipo === "abrindo" ? (
              <>
                <p className="eyebrow text-[#FF7A1A]">{cena.categoria}</p>
                <div className="mt-4 flex justify-center">
                  <BauIcone raridade={cena.raridade} balancando className="h-28 w-32" />
                </div>
                <p className="mt-4 font-display text-xl">{texto("abrindoBau", aluno.tipo)}</p>
              </>
            ) : (
              <>
                <p className="eyebrow text-[#FF7A1A]">{cena.dados.categoria}</p>
                {cena.dados.item ? (
                  <>
                    <p className="mt-1 font-display text-2xl">
                      {texto("festaItemTitulo", aluno.tipo)}
                    </p>
                    <motion.div
                      className="mt-5 flex justify-center"
                      initial={{ scale: 0.2, rotate: -30, opacity: 0 }}
                      animate={{ scale: 1, rotate: 0, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 190, damping: 12, delay: 0.12 }}
                    >
                      <MedalhaEmblema
                        icone={cena.dados.item.icone}
                        imagem={cena.dados.item.imagem}
                        raridade={cena.dados.item.raridade}
                        conquistada
                        tamanho="lg"
                      />
                    </motion.div>
                    <p className="mt-4 font-display text-xl">{cena.dados.item.nome}</p>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                      {ROTULO_SLOT[cena.dados.item.slot]} ·{" "}
                      {ROTULO_RARIDADE[cena.dados.item.raridade]}
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Já está na sua coleção. É um item de enfeite: ele não muda a sua faixa nem os
                      seus graus.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-1 font-display text-2xl">Coleção completa!</p>
                    <div className="mt-5 flex justify-center">
                      <BauIcone raridade={cena.dados.raridade} aberto className="h-24 w-28" />
                    </div>
                    <p className="mt-4 text-sm text-muted-foreground">
                      Você já tem todos os itens deste baú.
                    </p>
                    {cena.dados.gasConsolo > 0 && (
                      <p className="num mt-2 text-sm font-semibold text-[#FF7A1A]">
                        +{cena.dados.gasConsolo} GÁS de bônus
                      </p>
                    )}
                  </>
                )}
                <Button className="mt-5 w-full" onClick={fechar}>
                  Continuar
                </Button>
              </>
            )}
          </motion.div>
        </div>
      )}
    </section>
  );
}
