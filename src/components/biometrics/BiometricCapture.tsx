import { useCallback, useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2, RefreshCw, Info, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TerminalCamera } from "./TerminalCamera";
import { cn } from "@/lib/utils";

interface BiometricCaptureProps {
  studentName: string;
  /** JPEGs em base64, SEM o prefixo `data:`. Sempre 3: frente, esquerda e direita. */
  onCapture: (photos: string[]) => void;
  onCancel: () => void;
}

/**
 * Variar o ângulo no cadastro é o que evita falha de reconhecimento depois (HANDOVER do totem).
 * A validação do rosto (um único rosto, tamanho mínimo) é feita pelo serviço de reconhecimento ao enviar.
 */
const PASSOS = [
  { titulo: "De frente", dica: "Olhe direto para a câmera." },
  { titulo: "Rosto para a esquerda", dica: "Vire levemente o rosto para a esquerda, ainda olhando para a câmera." },
  { titulo: "Rosto para a direita", dica: "Vire levemente o rosto para a direita, ainda olhando para a câmera." },
] as const;

const QUALIDADE_JPEG = 0.85;

export function BiometricCapture({ studentName, onCapture, onCancel }: BiometricCaptureProps) {
  const [fotos, setFotos] = useState<string[]>([]); // data URLs, para a miniatura
  const [enviando, setEnviando] = useState(false);
  const quadro = useRef<HTMLCanvasElement | null>(null);

  // A câmera entrega o quadro mais recente neste canvas; a foto é tirada dele no clique.
  const aoReceberQuadro = useCallback((canvas: HTMLCanvasElement) => {
    quadro.current = canvas;
  }, []);

  const completo = fotos.length === PASSOS.length;
  const passo = PASSOS[Math.min(fotos.length, PASSOS.length - 1)]!;

  const tirarFoto = () => {
    const canvas = quadro.current;
    if (!canvas || canvas.width === 0 || completo) return;
    setFotos((atuais) => [...atuais, canvas.toDataURL("image/jpeg", QUALIDADE_JPEG)]);
  };

  const finalizar = () => {
    if (!completo) return;
    setEnviando(true);
    onCapture(fotos.map((f) => f.slice(f.indexOf(",") + 1)));
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-2xl uppercase tracking-wider">Captura Biométrica</h3>
        <p className="text-sm text-muted-foreground">
          Cadastro de <span className="font-bold text-foreground">{studentName}</span>: 3 fotos, uma de cada vez.
        </p>
      </div>

      <div className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-xl border border-border/50 bg-black">
        <TerminalCamera onFrame={aoReceberQuadro} intervalMs={250} className="aspect-[3/4] w-full sm:aspect-video" />
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <div className="w-[45%] aspect-[3/4] border-2 border-white/20 rounded-[40%]" />
        </div>
      </div>

      <ol className="grid grid-cols-3 gap-3">
        {PASSOS.map((p, i) => (
          <li
            key={p.titulo}
            className={cn(
              "border p-2 text-center text-[10px] font-bold uppercase tracking-wider",
              i < fotos.length ? "border-success/40 bg-success/5" : i === fotos.length ? "border-primary" : "border-border/50 text-muted-foreground",
            )}
          >
            {fotos[i] ? (
              <img src={fotos[i]} alt={`Foto ${i + 1}: ${p.titulo}`} className="mx-auto mb-1 aspect-video w-full object-cover" />
            ) : (
              <div className="mx-auto mb-1 flex aspect-video w-full items-center justify-center bg-muted/30">{i + 1}</div>
            )}
            {p.titulo}
          </li>
        ))}
      </ol>

      <Alert className={cn("rounded-none", completo ? "bg-success/5 border-success/20" : "bg-muted/30 border-border/50")}>
        {completo ? <CheckCircle2 className="h-4 w-4 text-success" /> : <Info className="h-4 w-4 text-muted-foreground" />}
        <AlertDescription className={completo ? "text-success font-medium" : "text-muted-foreground"}>
          {completo ? "Três fotos prontas. Confira as miniaturas e finalize." : `${passo.titulo}: ${passo.dica}`}
        </AlertDescription>
      </Alert>

      <div className="flex flex-col sm:flex-row gap-3">
        <Button variant="outline" className="flex-1 rounded-none uppercase tracking-widest text-xs h-12" onClick={onCancel} disabled={enviando}>
          Cancelar
        </Button>
        {fotos.length > 0 && (
          <Button
            variant="outline"
            className="flex-1 rounded-none uppercase tracking-widest text-xs h-12"
            onClick={() => setFotos([])}
            disabled={enviando}
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            Refazer
          </Button>
        )}
        {completo ? (
          <Button className="flex-1 rounded-none uppercase tracking-widest text-xs h-12 shadow-lg" onClick={finalizar} disabled={enviando}>
            {enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
            Finalizar Cadastro
          </Button>
        ) : (
          <Button className="flex-1 rounded-none uppercase tracking-widest text-xs h-12 shadow-lg" onClick={tirarFoto}>
            <Camera className="mr-2 h-4 w-4" />
            Tirar foto {fotos.length + 1} de {PASSOS.length}
          </Button>
        )}
      </div>

      <div className="bg-muted/20 p-4 border border-border/50">
        <h4 className="text-[10px] font-bold uppercase tracking-widest mb-2 flex items-center gap-2">
          <RefreshCw size={12} className="text-muted-foreground" />
          Requisitos de Qualidade
        </h4>
        <ul className="text-[10px] text-muted-foreground space-y-1 list-disc list-inside">
          <li>Tire as fotos na luz da academia: é onde o terminal vai reconhecer o aluno.</li>
          <li>Iluminação frontal uniforme (evite contra-luz).</li>
          <li>Apenas o aluno no quadro, com o rosto descoberto (sem óculos escuros ou bonés).</li>
          <li>Se alguma foto for recusada (sem rosto, rosto pequeno, mais de um rosto), o cadastro é cancelado e você refaz as três.</li>
        </ul>
      </div>
    </div>
  );
}
