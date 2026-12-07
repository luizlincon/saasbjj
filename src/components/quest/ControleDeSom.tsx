import { Volume2, VolumeX } from "lucide-react";
import { useEffect } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ROTULO_DO_VOLUME, VOLUMES_DO_SOM } from "@/lib/quest-som";
import { definirConfigDoSom, prepararSom, tocarSom, useConfigDoSom } from "./som";

/**
 * Controle de som do Quest (cabeçalho): liga/desliga e volume, com "Testar som". Fica desligado até a pessoa ligar e a escolha vale só neste
 * aparelho. Também libera o áudio do navegador no primeiro toque na página, para os sons dos acontecimentos poderem tocar depois.
 */
export function ControleDeSom() {
  const cfg = useConfigDoSom();

  useEffect(() => {
    const liberar = () => prepararSom();
    window.addEventListener("pointerdown", liberar, { once: true });
    return () => window.removeEventListener("pointerdown", liberar);
  }, []);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={
            cfg.ligado
              ? "Sons do jogo: ligados. Abrir ajustes"
              : "Sons do jogo: desligados. Abrir ajustes"
          }
          className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card hover:bg-muted"
        >
          {cfg.ligado ? (
            <Volume2 className="h-5 w-5" aria-hidden />
          ) : (
            <VolumeX className="h-5 w-5 text-muted-foreground" aria-hidden />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-4">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <label htmlFor="som-do-jogo" className="text-sm font-semibold">
            Sons do jogo
          </label>
          <Switch
            id="som-do-jogo"
            checked={cfg.ligado}
            onCheckedChange={(ligado) => {
              definirConfigDoSom({ ligado });
              if (ligado) {
                prepararSom();
                tocarSom("teste");
              }
            }}
          />
        </div>

        <div>
          <p className="text-xs text-muted-foreground">Volume</p>
          <div
            role="group"
            aria-label="Volume dos sons"
            className="mt-1.5 grid grid-cols-3 gap-1.5"
          >
            {VOLUMES_DO_SOM.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={cfg.volume === v}
                disabled={!cfg.ligado}
                onClick={() => {
                  definirConfigDoSom({ volume: v });
                  tocarSom("teste");
                }}
                className={`min-h-11 rounded-md border px-2 text-sm disabled:opacity-50 ${cfg.volume === v ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}
              >
                {ROTULO_DO_VOLUME[v]}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={!cfg.ligado}
          onClick={() => {
            prepararSom();
            tocarSom("teste");
          }}
          className="min-h-11 w-full rounded-md border border-border text-sm font-semibold hover:bg-muted disabled:opacity-50"
        >
          Testar som
        </button>

        <p className="text-[11px] leading-snug text-muted-foreground">
          Os sons são curtos e opcionais. A sua escolha fica só neste aparelho, e eles só tocam
          depois de um toque seu na página.
        </p>
      </PopoverContent>
    </Popover>
  );
}
