import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IMAGEM_RECOMENDADA } from "@/lib/anuncios";
import { ErroImagem, imagemDaAreaDeTransferencia, prepararImagem } from "@/lib/imagem-upload";
import { cn } from "@/lib/utils";

/**
 * Escolher a imagem do anúncio como no GitHub: arrastar para a área, colar (Ctrl+V) ou clicar para abrir a galeria (celular)
 * ou os arquivos (computador). Mostra a prévia e permite trocar ou remover.
 */
export function SeletorImagem({ valor, onChange }: { valor: string | null; onChange: (dataUrl: string | null) => void }) {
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
        const pronta = await prepararImagem(file);
        setAvisos(pronta.avisos);
        onChange(pronta.dataUrl);
      } catch (e) {
        setErro(e instanceof ErroImagem ? e.message : "Não consegui usar essa imagem.");
      } finally {
        setProcessando(false);
        if (entrada.current) entrada.current.value = "";
      }
    },
    [onChange],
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
    window.addEventListener("paste", colar);
    return () => window.removeEventListener("paste", colar);
  }, [receber]);

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    void receber(e.dataTransfer.files?.[0]);
  };

  return (
    <div>
      <input ref={entrada} type="file" accept="image/*" className="sr-only" aria-label="Escolher imagem" onChange={(e) => void receber(e.target.files?.[0])} />
      {valor ? (
        <div className="flex items-center gap-4 rounded-xl border border-border bg-background p-3">
          <img src={valor} alt="Imagem do anúncio" className="h-20 w-20 rounded-lg border border-border object-cover sm:h-24 sm:w-24" />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => entrada.current?.click()} disabled={processando}>
              <ImagePlus className="mr-2 h-4 w-4" />
              Trocar imagem
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => {
                setAvisos([]);
                onChange(null);
              }}
              disabled={processando}
            >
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
          {processando ? <Loader2 className="h-6 w-6 animate-spin text-accent" /> : <ImagePlus className="h-6 w-6 text-accent" />}
          <span className="text-sm font-medium text-foreground">{processando ? "Preparando a imagem…" : "Toque para escolher da galeria ou do computador"}</span>
          <span className="text-xs text-muted-foreground">Ou arraste a imagem para cá, ou cole com Ctrl+V.</span>
          <span className="text-xs text-muted-foreground">
            JPG, PNG, WebP ou GIF · ideal {IMAGEM_RECOMENDADA}×{IMAGEM_RECOMENDADA} px (quadrada) · até 15 MB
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
