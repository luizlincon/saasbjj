import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { Film, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BANNER, IMAGEM_RECOMENDADA, LIMITES_MIDIA, type TipoMidia } from "@/lib/anuncios";
import { ErroImagem, imagemDaAreaDeTransferencia, prepararMidia, type UsoImagem } from "@/lib/imagem-upload";
import { cn } from "@/lib/utils";

export interface ValorMidia {
  imagem: string | null;
  midia: { tipo: TipoMidia; dataUrl: string } | null;
}

/**
 * Escolher a imagem, o GIF ou o vídeo curto do anúncio como no GitHub: arrastar para a área, colar (Ctrl+V) ou clicar para
 * abrir a galeria (celular) ou os arquivos (computador). Mostra a prévia e permite trocar ou remover.
 */
export function SeletorImagem({ valor, onChange, uso = "padrao" }: { valor: ValorMidia; onChange: (v: ValorMidia) => void; uso?: UsoImagem }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [arrastando, setArrastando] = useState(false);
  const [processando, setProcessando] = useState(false);
  const [erro, setErro] = useState("");
  const [avisos, setAvisos] = useState<string[]>([]);

  const receber = useCallback(
    async (file: File | null | undefined) => {
      if (!file) return;
      setErro("");
      setAvisos([]);
      setProcessando(true);
      try {
        const pronta = await prepararMidia(file, uso);
        setAvisos(pronta.avisos);
        onChange({ imagem: pronta.imagem, midia: pronta.midia });
      } catch (e) {
        setErro(e instanceof ErroImagem ? e.message : "Não consegui usar esse arquivo.");
      } finally {
        setProcessando(false);
        if (entrada.current) entrada.current.value = "";
      }
    },
    [onChange, uso],
  );

  // Colar uma imagem copiada (print, foto) em qualquer lugar da tela enquanto o formulário está aberto.
  useEffect(() => {
    const colar = (e: ClipboardEvent) => {
      const f = imagemDaAreaDeTransferencia(e);
      if (f) {
        e.preventDefault();
        void receber(f);
      }
    };
    if (uso === "celular") return;
    window.addEventListener("paste", colar);
    return () => window.removeEventListener("paste", colar);
  }, [receber]);
  const larga = uso === "banner";

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    void receber(e.dataTransfer.files?.[0]);
  };

  const remover = () => {
    setAvisos([]);
    onChange({ imagem: null, midia: null });
  };

  return (
    <div>
      <input ref={entrada} type="file" accept={uso === "celular" ? "image/jpeg,image/png,image/webp" : "image/*,video/mp4,video/webm,video/quicktime"} className="sr-only" aria-label="Escolher imagem, GIF ou vídeo" onChange={(e) => void receber(e.target.files?.[0])} />
      {valor.imagem ? (
        <div className={cn("flex flex-wrap items-center gap-4 rounded-xl border border-border bg-background p-3", larga && "flex-col items-stretch")}>
          {valor.midia ? (
            <div className="relative aspect-video w-44 overflow-hidden rounded-lg border border-border bg-black sm:w-56">
              {valor.midia.tipo === "video" ? (
                <video src={valor.midia.dataUrl} poster={valor.imagem} autoPlay muted loop playsInline className="h-full w-full object-cover" />
              ) : (
                <img src={valor.midia.dataUrl} alt="Prévia do GIF" className="h-full w-full object-cover" />
              )}
              <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                {valor.midia.tipo === "video" ? "Vídeo" : "GIF"}
              </span>
            </div>
          ) : larga ? (
            <img src={valor.imagem} alt="Banner do anúncio" className="h-auto max-h-40 w-full rounded-lg border border-border object-contain" />
          ) : uso === "celular" ? (
            <img src={valor.imagem} alt="Banner para celular" className="h-auto max-h-48 w-56 rounded-lg border border-border object-contain" />
          ) : (
            <img src={valor.imagem} alt="Imagem do anúncio" className="h-20 w-20 rounded-lg border border-border object-cover sm:h-24 sm:w-24" />
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => entrada.current?.click()} disabled={processando}>
              {processando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}
              Trocar
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={remover} disabled={processando}>
              <Trash2 className="mr-2 h-4 w-4" />
              Remover
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => entrada.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setArrastando(true);
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={soltar}
          disabled={processando}
          className={cn(
            "flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
            arrastando ? "border-accent bg-accent/5" : "border-border hover:border-accent/60 hover:bg-muted/40",
          )}
        >
          {processando ? (
            <Loader2 className="h-6 w-6 animate-spin text-accent" />
          ) : (
            <span className="flex items-center gap-2 text-accent">
              <ImagePlus className="h-6 w-6" />
              <Film className="h-6 w-6" />
            </span>
          )}
          <span className="text-sm font-medium text-foreground">
            {processando ? "Preparando o arquivo…" : uso === "celular" ? "Toque para escolher a versão para celular" : uso === "banner" ? "Toque para escolher o banner (imagem, GIF ou vídeo)" : "Toque para escolher imagem, GIF ou vídeo da galeria ou do computador"}
          </span>
          <span className="text-xs text-muted-foreground">Ou arraste o arquivo para cá, ou cole com Ctrl+V.</span>
          <span className="text-xs text-muted-foreground">
            {uso === "banner"
              ? `Ideal ${BANNER.recomendado.w}×${BANNER.recomendado.h} px (faixa larga) · JPG, PNG ou WebP · também aceita GIF ou vídeo`
              : uso === "celular"
                ? `Ideal ${BANNER.celular.w}×${BANNER.celular.h} px · JPG, PNG ou WebP`
                : `Imagem: JPG, PNG ou WebP, ideal ${IMAGEM_RECOMENDADA}×${IMAGEM_RECOMENDADA} px · GIF até ${(LIMITES_MIDIA.gifBytes / 1048576).toFixed(1).replace(".", ",")} MB · Vídeo MP4 ou WebM até ${LIMITES_MIDIA.videoBytes / 1048576} MB e ${LIMITES_MIDIA.videoSegundosMax} s`}
          </span>
        </button>
      )}
      {avisos.map((a) => (
        <p key={a} role="status" className="mt-2 text-sm text-amber-600 dark:text-amber-400">
          ⚠ {a}
        </p>
      ))}
      {erro && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
