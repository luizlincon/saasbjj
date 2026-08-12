import { useState, useCallback, useRef, useEffect } from "react";
import { Camera, RefreshCw, CheckCircle2, XCircle, User, Loader2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TerminalCamera } from "./TerminalCamera";
import { generateFaceEmbedding as detectFace } from "@/services/biometrics/processor";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface BiometricCaptureProps {
  studentName: string;
  onCapture: (descriptor: number[]) => void;
  onCancel: () => void;
}

type DetectionStatus = "idle" | "detecting" | "found" | "error" | "multiple" | "low_confidence";

export function BiometricCapture({ studentName, onCapture, onCancel }: BiometricCaptureProps) {
  const [status, setStatus] = useState<DetectionStatus>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [lastDescriptor, setLastDescriptor] = useState<number[] | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);

  // Cooldown para evitar excesso de processamento
  const lastProcessedRef = useRef<number>(0);
  const processingRef = useRef<boolean>(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsInitializing(false), 2000);
    return () => clearTimeout(timer);
  }, []);

  const handleFrame = useCallback(async (canvas: HTMLCanvasElement) => {
    if (processingRef.current || Date.now() - lastProcessedRef.current < 800) return;
    if (isCapturing) return;

    processingRef.current = true;
    try {
      const detection = await detectFace(canvas);
      
      if (!detection) {
        setStatus("idle");
        setLastDescriptor(null);
      } else if (detection.descriptor) {
        // Simulação de validação básica de qualidade baseada no face-api.js detectado
        setLastDescriptor(Array.from(detection.descriptor));
        setStatus("found");
      }
    } catch (err) {
      console.error("Erro na detecção:", err);
      setStatus("error");
    } finally {
      lastProcessedRef.current = Date.now();
      processingRef.current = false;
    }
  }, [isCapturing]);

  const confirmCapture = () => {
    if (lastDescriptor) {
      setIsCapturing(true);
      onCapture(lastDescriptor);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-2xl uppercase tracking-wider">Captura Biométrica</h3>
        <p className="text-sm text-muted-foreground">
          Posicione o rosto do aluno <span className="font-bold text-foreground">{studentName}</span> no centro da moldura.
        </p>
      </div>

      <div className="relative mx-auto w-full max-w-xl overflow-hidden border border-border/50 bg-black">
        <TerminalCamera 
          onFrame={handleFrame} 
          className="aspect-video w-full"
        />
        
        {/* Overlay de Guia */}
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
          <div className={cn(
            "w-[45%] aspect-[3/4] border-2 rounded-[40%] flex items-center justify-center transition-all duration-300",
            status === "found" ? "border-success shadow-[0_0_40px_rgba(34,197,94,0.3)]" : 
            status === "multiple" ? "border-destructive" :
            "border-white/20"
          )}>
            {status === "found" && (
              <div className="bg-success/90 text-white p-2 rounded-full animate-in zoom-in duration-300">
                <CheckCircle2 size={24} />
              </div>
            )}
          </div>
        </div>

        {isInitializing && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm">
            <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
            <p className="font-display text-xs uppercase tracking-[0.2em] text-white">Carregando Inteligência Facial...</p>
          </div>
        )}
      </div>

      <div className="space-y-4">
        {status === "found" ? (
          <Alert className="bg-success/5 border-success/20 rounded-none animate-in fade-in slide-in-from-bottom-2">
            <CheckCircle2 className="h-4 w-4 text-success" />
            <AlertDescription className="text-success font-medium">
              Rosto detectado com sucesso. Pronto para cadastrar.
            </AlertDescription>
          </Alert>
        ) : (
          <Alert className="bg-muted/30 border-border/50 rounded-none">
            <Info className="h-4 w-4 text-muted-foreground" />
            <AlertDescription className="text-muted-foreground">
              Aguardando detecção estável de um único rosto...
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <Button 
            variant="outline" 
            className="flex-1 rounded-none uppercase tracking-widest text-xs h-12"
            onClick={onCancel}
            disabled={isCapturing}
          >
            Cancelar
          </Button>
          <Button 
            className="flex-1 rounded-none uppercase tracking-widest text-xs h-12 shadow-lg"
            disabled={status !== "found" || isCapturing}
            onClick={confirmCapture}
          >
            {isCapturing ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Camera className="mr-2 h-4 w-4" />
            )}
            Finalizar Cadastro
          </Button>
        </div>
      </div>

      <div className="bg-muted/20 p-4 border border-border/50">
        <h4 className="text-[10px] font-bold uppercase tracking-widest mb-2 flex items-center gap-2">
          <RefreshCw size={12} className="text-muted-foreground" />
          Requisitos de Qualidade
        </h4>
        <ul className="text-[10px] text-muted-foreground space-y-1 list-disc list-inside">
          <li>Iluminação frontal uniforme (evite contra-luz).</li>
          <li>Fundo neutro, se possível.</li>
          <li>Rosto descoberto (sem óculos escuros ou bonés).</li>
          <li>Expressão neutra ou leve sorriso.</li>
        </ul>
      </div>
    </div>
  );
}
