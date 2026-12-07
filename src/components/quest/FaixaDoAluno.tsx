import { BELT_SWATCH, beltLabel, GRAU_MAXIMO, type Belt } from "@/lib/checkmat";

/**
 * A faixa de verdade do aluno (cor, listra central das infantis bicolores e ponteira preta) e os graus como marcas brancas,
 * como na ponteira do kimono. Só mostra: a graduação real é do professor.
 */
export function FaixaDoAluno({
  faixa,
  grau,
  grande = false,
}: {
  faixa: Belt;
  grau: number;
  grande?: boolean;
}) {
  const nome = beltLabel(faixa);
  const graus = Math.min(GRAU_MAXIMO, Math.max(0, Math.floor(grau)));
  return (
    <div>
      <div
        role="img"
        aria-label={`Faixa ${nome}, ${graus === 0 ? "sem graus" : `${graus}º grau`}`}
        className={`relative w-full overflow-hidden rounded-md border border-black/40 shadow-inner ${grande ? "h-12 sm:h-14" : "h-8"}`}
        style={{ background: BELT_SWATCH[faixa] ?? "transparent" }}
      >
        {/* A ponteira (último quarto) é onde ficam os graus. */}
        <div
          aria-hidden
          className="absolute inset-y-0 right-[4%] flex w-[20%] items-center justify-evenly"
        >
          {Array.from({ length: GRAU_MAXIMO }, (_, i) => (
            <span
              key={i}
              className={`h-[70%] w-1.5 rounded-[1px] transition-colors duration-500 ${i < graus ? "bg-white shadow-[0_0_4px_rgba(255,255,255,0.8)]" : "bg-white/15"}`}
            />
          ))}
        </div>
      </div>
      <p className="mt-1.5 text-sm">
        <strong>{nome}</strong>{" "}
        <span className="text-muted-foreground">
          · {graus === 0 ? "sem graus" : `${graus}º grau`}
        </span>
      </p>
    </div>
  );
}
