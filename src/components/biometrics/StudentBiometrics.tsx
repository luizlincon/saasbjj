import { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Shield, ShieldAlert, Scan, Trash2, Fingerprint, Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { enrollFacialProfile, deactivateBiometrics } from "@/services/biometrics/biometrics.functions";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useServerFn } from "@tanstack/react-start";
import { TerminalCamera } from "./TerminalCamera";
import { generateFaceEmbedding, detectAllFaces } from "@/services/biometrics/processor";

type BiometricStatus = {
  active: boolean;
  status: string;
  consent_given: boolean;
  photo_url: string | null;
  updated_at: string;
};

export function StudentBiometrics({ studentId }: { studentId: string }) {
  const qc = useQueryClient();
  const [showConsent, setShowConsent] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const lastFrameRef = useRef<HTMLCanvasElement | null>(null);

  const enroll = useServerFn(enrollFacialProfile);
  const deactivate = useServerFn(deactivateBiometrics);

  const { data: profile, isLoading } = useQuery({
    queryKey: ["student-biometrics", studentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_facial_status")
        .select("*")
        .eq("student_id", studentId)
        .maybeSingle();
      if (error) throw error;
      return data as BiometricStatus | null;
    },
  });

  const handleDeactivate = async () => {
    try {
      await deactivate({ data: { studentId } });
      toast.success("Biometria desativada.");
      qc.invalidateQueries({ queryKey: ["student-biometrics", studentId] });
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleConsentAccept = () => {
    setShowConsent(false);
    setIsCapturing(true);
  };

  const handleCapture = async () => {
    if (!lastFrameRef.current) {
      toast.error("Posicione o rosto em frente à câmera.");
      return;
    }

    setIsProcessing(true);
    try {
      // 1. Verificar quantidade de rostos primeiro
      const allFaces = await detectAllFaces(lastFrameRef.current);
      
      if (allFaces.length === 0) {
        toast.error("Rosto não detectado. Posicione o aluno corretamente diante da câmera.");
        setIsProcessing(false);
        return;
      }

      if (allFaces.length > 1) {
        toast.error("Mais de um rosto detectado. Deixe apenas o aluno no enquadramento.");
        setIsProcessing(false);
        return;
      }

      // 2. Com exatamente 1 rosto, gerar o embedding
      const facialData = await generateFaceEmbedding(lastFrameRef.current);
      
      if (!facialData) {
        toast.error("Erro ao extrair características faciais. Tente novamente.");
        setIsProcessing(false);
        return;
      }

      await enroll({
        data: {
          studentId,
          termVersion: "v1-2026",
          consentGiven: true,
          descriptor: facialData.descriptor,
        },
      });

      toast.success("Biometria cadastrada com sucesso.");
      setIsCapturing(false);
      qc.invalidateQueries({ queryKey: ["student-biometrics", studentId] });
    } catch (e: any) {
      toast.error(e.message || "Erro ao processar biometria.");
    } finally {
      setIsProcessing(false);
    }
  };

  if (isLoading) return <div className="h-24 animate-pulse rounded-lg bg-muted" />;

  const hasBiometry = profile?.active && profile?.consent_given;

  return (
    <div className="rounded-lg border border-border bg-card p-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-full bg-accent/10 p-2.5 text-accent">
            <Fingerprint className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Biometria Facial</h3>
            <div className="mt-1 flex items-center gap-2">
              <StatusPill tone={hasBiometry ? "success" : "muted"}>
                {hasBiometry ? "Cadastrada" : "Não cadastrada"}
              </StatusPill>
              {profile && !profile.active && profile.status === "inativo" && (
                <StatusPill tone="danger">Desativada</StatusPill>
              )}
            </div>
          </div>
        </div>

        <div className="flex gap-2">
          {hasBiometry ? (
            <>
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Trash2 className="mr-2 h-4 w-4" /> Desativar
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Desativar Biometria?</DialogTitle>
                    <DialogDescription>
                      Isso impedirá que o aluno utilize o terminal facial para check-in. O histórico de presenças não será afetado.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => {}}>Cancelar</Button>
                    <Button variant="destructive" onClick={handleDeactivate}>Confirmar Desativação</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <Button size="sm" onClick={() => setShowConsent(true)}>
                <Scan className="mr-2 h-4 w-4" /> Recapturar
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => setShowConsent(true)}>
              <Scan className="mr-2 h-4 w-4" /> Cadastrar Facial
            </Button>
          )}
        </div>
      </div>

      {/* Consent Dialog */}
      <Dialog open={showConsent} onOpenChange={setShowConsent}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-accent" />
              Consentimento Biométrico
            </DialogTitle>
            <DialogDescription className="text-foreground pt-4">
              <div className="space-y-4 text-sm leading-relaxed overflow-y-auto max-h-[60vh] pr-4">
                <p>
                  Para agilizar sua entrada na <strong>Progressive BJJ</strong>, utilizamos tecnologia de reconhecimento facial.
                  Ao clicar em <strong>"Aceitar e Capturar"</strong>, você concorda com o seguinte:
                </p>
                <div className="rounded-md bg-muted p-4 space-y-3 border border-border">
                  <h4 className="font-bold text-xs uppercase tracking-wider">Finalidade</h4>
                  <p>Sua biometria facial será utilizada <strong>exclusivamente</strong> para controle de acesso e registro de presença em nossos treinos.</p>
                  
                  <h4 className="font-bold text-xs uppercase tracking-wider">Privacidade</h4>
                  <p>Os dados são criptografados e armazenados com segurança. Não compartilhamos sua biometria com terceiros ou utilizamos para fins de marketing.</p>
                  
                  <h4 className="font-bold text-xs uppercase tracking-wider">Seus Direitos</h4>
                  <p>Você pode solicitar a exclusão ou desativação do seu perfil facial a qualquer momento através da recepção.</p>
                </div>
                <p className="text-xs text-muted-foreground italic">
                  * Caso o aluno seja menor de idade, este aceite deve ser confirmado pelo responsável legal.
                </p>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-6 flex gap-2">
            <Button variant="outline" onClick={() => setShowConsent(false)}>Cancelar</Button>
            <Button onClick={handleConsentAccept}>
              Aceitar e Iniciar Captura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Capture Dialog */}
      <Dialog open={isCapturing} onOpenChange={setIsCapturing}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-accent" />
              Captura Facial
            </DialogTitle>
            <DialogDescription>
              Posicione o rosto dentro da moldura e aguarde a detecção.
            </DialogDescription>
          </DialogHeader>
          
          <div className="relative aspect-video bg-black overflow-hidden border border-border">
            <TerminalCamera 
              onFrame={(canvas) => {
                lastFrameRef.current = canvas;
              }}
              className="w-full h-full"
            />
          </div>

          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setIsCapturing(false)} disabled={isProcessing}>
              Cancelar
            </Button>
            <Button onClick={handleCapture} disabled={isProcessing}>
              {isProcessing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Processando...
                </>
              ) : (
                <>
                  <Scan className="mr-2 h-4 w-4" />
                  Capturar Agora
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <p className="mt-4 text-[11px] text-muted-foreground leading-normal">
        A biometria facial é um dado sensível. Na Progressive BJJ, tratamos sua privacidade como prioridade. 
        Os templates biométricos são protegidos por RLS e nunca são expostos fora do ambiente seguro de identificação.
      </p>
    </div>
  );
}