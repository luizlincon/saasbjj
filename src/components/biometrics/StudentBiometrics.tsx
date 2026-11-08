import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, Fingerprint, Scan, Loader2, AlertCircle } from "lucide-react";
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
import { BIOMETRIC_TERM_VERSION } from "@/lib/biometric-term";
import { BiometricConsent } from "./BiometricConsent";
import { BiometricCapture } from "./BiometricCapture";

type BiometricStatus = {
  active: boolean;
  status: string;
  consent_given: boolean;
  photo_url: string | null;
  updated_at: string;
  rostos?: number | null;
};

interface StudentBiometricsProps {
  studentId: string;
  studentName?: string;
  isMinor?: boolean;
  guardianName?: string | undefined;
}


export function StudentBiometrics({ 
  studentId, 
  studentName = "Aluno", 
  isMinor = false,
  guardianName 
}: StudentBiometricsProps) {
  const qc = useQueryClient();
  const [showConsent, setShowConsent] = useState(false);
  const [showCapture, setShowCapture] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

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
    setIsProcessing(true);
    try {
      await deactivate({ data: { studentId } });
      toast.success("Biometria desativada.");
      qc.invalidateQueries({ queryKey: ["student-biometrics", studentId] });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCaptureComplete = async (photos: string[]) => {
    setIsProcessing(true);
    try {
      await enroll({
        data: {
          studentId,
          termVersion: `${BIOMETRIC_TERM_VERSION}-admin`,
          consentGiven: true,
          photos,
        },
      });

      toast.success("Biometria cadastrada com sucesso!");
      setShowCapture(false);
      qc.invalidateQueries({ queryKey: ["student-biometrics", studentId] });
    } catch (e: any) {
      toast.error(e.message || "Erro ao salvar biometria.");
    } finally {
      setIsProcessing(false);
    }
  };

  if (isLoading) return <div className="h-24 animate-pulse rounded-lg bg-muted" />;

  const hasBiometry = profile?.active && profile?.consent_given;
  const isInactive = profile && !profile.active && profile.status === "desativado";

  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="rounded-full bg-primary/10 p-2.5 text-primary">
            <Fingerprint className="h-6 w-6" />
          </div>
          <div>
            <h3 className="font-display text-lg tracking-tight text-foreground">Biometria Facial</h3>
            <div className="mt-1 flex items-center gap-2">
              <StatusPill tone={hasBiometry ? "success" : "muted"}>
                {hasBiometry ? `Cadastrada${profile?.rostos ? ` · ${profile.rostos} fotos` : ""}` : "Não cadastrada"}
              </StatusPill>
              {isInactive && (
                <StatusPill tone="danger">Desativada</StatusPill>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {hasBiometry && (
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="rounded-none border-destructive/20 text-destructive hover:bg-destructive/5">
                  <Trash2 className="mr-2 h-4 w-4" /> Desativar
                </Button>
              </DialogTrigger>
              <DialogContent className="rounded-none">
                <DialogHeader>
                  <DialogTitle>Desativar Biometria?</DialogTitle>
                  <DialogDescription>
                    As fotos e os dados faciais do aluno serão apagados do servidor de reconhecimento, e ele deixará de usar o terminal facial. O histórico de presenças não será afetado.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter className="gap-2 sm:gap-0">
                  <Button variant="outline" className="rounded-none">Cancelar</Button>
                  <Button variant="destructive" className="rounded-none" onClick={handleDeactivate} disabled={isProcessing}>
                    {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirmar Desativação"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}

          <Button 
            size="sm" 
            onClick={() => setShowConsent(true)}
            className="rounded-none px-6"
          >
            <Scan className="mr-2 h-4 w-4" /> 
            {hasBiometry ? "Recapturar" : "Cadastrar Facial"}
          </Button>
        </div>
      </div>

      <BiometricConsent 
        isOpen={showConsent}
        onClose={() => setShowConsent(false)}
        onConfirm={() => {
          setShowConsent(false);
          setShowCapture(true);
        }}
        studentName={studentName}
        isMinor={isMinor}
        guardianName={guardianName}
      />

      <Dialog open={showCapture} onOpenChange={(open) => !isProcessing && setShowCapture(open)}>
        <DialogContent className="top-0 left-0 h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-none border-0 p-0 sm:max-w-none">
          <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
            {isProcessing ? (
              <div className="flex flex-col items-center justify-center py-20 space-y-4">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
                <p className="font-display text-xl uppercase tracking-widest animate-pulse text-muted-foreground">
                  Enviando fotos ao servidor...
                </p>
              </div>
            ) : (
              <BiometricCapture 
                studentName={studentName}
                onCapture={handleCaptureComplete}
                onCancel={() => setShowCapture(false)}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      <div className="mt-5 bg-muted/20 p-4 border-t border-border/40 flex gap-3">
        <AlertCircle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          <strong>Aviso:</strong> A biometria facial deve ser capturada pessoalmente. O administrador é responsável por garantir que o consentimento foi devidamente obtido e que o rosto capturado pertence ao aluno <strong>{studentName}</strong>.
        </p>
      </div>
    </div>
  );
}
