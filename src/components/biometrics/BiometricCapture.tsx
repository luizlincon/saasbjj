import React, { useRef, useState, useEffect } from "react";
import { TerminalCamera, type RecognitionResult } from "./TerminalCamera";
import { Button } from "@/components/ui/button";
import { detectAllFaces, generateFaceEmbedding } from "@/services/biometrics/processor";
import { toast } from "sonner";
import { Loader2, Camera, CheckCircle2, AlertTriangle, Scan } from "lucide-react";
import { cn } from "@/lib/utils";

interface BiometricCaptureProps {
  onCapture: (descriptor: number[], photoUrl?: string) => void;
  onCancel: () => void;
  studentName: string;
}

export function BiometricCapture({ onCapture, onCancel, studentName }: BiometricCaptureProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastResult, setLastResult] = useState<RecognitionResult | null>(null);
  const [faceData, setFaceData] = useState<{ descriptor: number[], canvas: HTMLCanvasElement } | null>(null);
  
  const handleFrame = async (canvas: HTMLCanvasElement) => {
    if (isProcessing || faceData) return;

    // Apenas monitorar para feedback visual
    try {
      const allFaces = await detectAllFaces(canvas);
      if (allFaces.length === 0) {
        setLastResult({ status: "no_face", timestamp: new Date() });
      } else if (allFaces.length > 1) {
        setLastResult({ status: "multiple_faces", timestamp: new Date() });
      } else {
        setLastResult({ status: "analyzing", timestamp: new Date(), message: "Rosto detectado" });
      }
    } catch (err) {
      console.error("Frame detection error:", err);
    }
  };

  const captureFace = async (canvas: HTMLCanvasElement) => {
    if (isProcessing) return;
    
    setIsProcessing(true);
    setLastResult({ status: "analyzing", timestamp: new Date(), message: "Processando..." });

    try {
      const allFaces = await detectAllFaces(canvas);
      
      if (allFaces.length === 0) {
        toast.error("Nenhum rosto detectado. Ajuste a posição.");
        setLastResult({ status: "no_face", timestamp: new Date() });
        setIsProcessing(false);
        return;
      }
      
      if (allFaces.length > 1) {
        toast.error("Múltiplos rostos detectados. Apenas uma pessoa deve estar na imagem.");
        setLastResult({ status: "multiple_faces", timestamp: new Date() });
        setIsProcessing(false);
        return;
      }

      const result = await generateFaceEmbedding(canvas);
      
      if (!result) {
        toast.error("Não foi possível gerar um perfil biométrico estável. Tente melhorar a iluminação.");
        setLastResult({ status: "uncertain", timestamp: new Date() });
        setIsProcessing(false);
        return;
      }

      // Sucesso
      setFaceData({ descriptor: result.descriptor, canvas: canvas });
      setLastResult({ 
        status: "match", 
        studentName, 
        timestamp: new Date(), 
        message: "Perfil capturado com sucesso!" 
      });
      toast.success("Biometria capturada!");

    } catch (err) {
      toast.error("Erro no motor de reconhecimento facial.");
      console.error(err);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirm = () => {
    if (faceData) {
      // Em um cenário real, poderíamos salvar o blob da imagem em um bucket e enviar a URL
      // Por enquanto enviamos apenas o descriptor
      onCapture(faceData.descriptor);
    }
  };

  return (
    <div className="flex flex-col gap-6 animate-in fade-in duration-500">
      <div className="text-center space-y-2">
        <h3 className="font-display text-2xl text-foreground">Captura de Biometria</h3>
        <p className="text-muted-foreground text-sm uppercase tracking-widest">Aluno: {studentName}</p>
      </div>

      <div className="relative aspect-video w-full max-w-2xl mx-auto border border-border/20 bg-black overflow-hidden group">
        {!faceData ? (
          <>
            <TerminalCamera 
              onFrame={handleFrame}
              className="w-full h-full"
              lastResult={lastResult}
            />
            <div className="absolute inset-0 pointer-events-none border-2 border-white/5 flex items-center justify-center">
               <Scan className="h-12 w-12 text-white/20 animate-pulse" />
            </div>
            
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20">
              <Button 
                size="lg" 
                onClick={() => {
                  const video = document.querySelector('video');
                  if (video) {
                    const canvas = document.createElement('canvas');
                    canvas.width = video.videoWidth;
                    canvas.height = video.videoHeight;
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                      ctx.drawImage(video, 0, 0);
                      captureFace(canvas);
                    }
                  }
                }}
                disabled={isProcessing}
                className="rounded-none px-10 h-14 bg-primary hover:bg-primary/90 shadow-xl"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Processando...
                  </>
                ) : (
                  <>
                    <Camera className="mr-2 h-5 w-5" />
                    Capturar Rosto
                  </>
                )}
              </Button>
            </div>
          </>
        ) : (
          <div className="relative w-full h-full flex items-center justify-center bg-muted/20">
            <div className="relative w-2/3 aspect-[3/4] border-2 border-success overflow-hidden bg-black">
               <canvas 
                 ref={(el) => {
                   if (el && faceData) {
                     el.width = faceData.canvas.width;
                     el.height = faceData.canvas.height;
                     el.getContext('2d')?.drawImage(faceData.canvas, 0, 0);
                   }
                 }}
                 className="w-full h-full object-cover grayscale-[50%]"
               />
               <div className="absolute inset-0 bg-success/10 pointer-events-none" />
               <div className="absolute top-4 right-4 bg-success text-white p-2 rounded-full shadow-lg">
                 <CheckCircle2 className="h-6 w-6" />
               </div>
            </div>
          </div>
        )}
      </div>

      <div className="max-w-md mx-auto w-full space-y-4">
        {faceData ? (
          <div className="flex flex-col gap-3">
            <Button 
              onClick={handleConfirm}
              className="w-full rounded-none h-12 text-base font-bold"
            >
              Confirmar e Salvar Biometria
            </Button>
            <Button 
              variant="outline" 
              onClick={() => {
                setFaceData(null);
                setLastResult(null);
              }}
              className="w-full rounded-none h-12"
            >
              Tentar Novamente
            </Button>
          </div>
        ) : (
          <div className="bg-muted/30 p-4 border border-border/50 rounded-none flex gap-3 text-xs">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
            <div className="text-muted-foreground leading-relaxed">
              <strong>Dica de captura:</strong> Garanta que o ambiente esteja bem iluminado e o rosto do aluno esteja centralizado, sem óculos escuros ou bonés que cubram os olhos.
            </div>
          </div>
        )}
        
        {!faceData && (
          <Button variant="ghost" onClick={onCancel} className="w-full text-muted-foreground">
            Cancelar Procedimento
          </Button>
        )}
      </div>
    </div>
  );
}
