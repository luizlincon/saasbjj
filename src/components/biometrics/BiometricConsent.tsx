import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ShieldCheck, AlertCircle } from "lucide-react";
import { BIOMETRIC_TERM_ITEMS } from "@/lib/biometric-term";

interface BiometricConsentProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  studentName: string;
  isMinor: boolean;
  guardianName: string | undefined;
}


export function BiometricConsent({ 
  isOpen, 
  onClose, 
  onConfirm, 
  studentName, 
  isMinor,
  guardianName 
}: BiometricConsentProps) {
  const [accepted, setAccepted] = useState(false);

  const handleConfirm = () => {
    if (accepted) {
      onConfirm();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto rounded-none border-border bg-card">
        <DialogHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="bg-primary/10 p-2 rounded-full">
              <ShieldCheck className="h-6 w-6 text-primary" />
            </div>
            <DialogTitle className="font-display text-xl uppercase tracking-wider">
              Consentimento Biométrico
            </DialogTitle>
          </div>
          <DialogDescription className="text-muted-foreground text-sm leading-relaxed">
            {isMinor ? (
              <>
                Eu, <strong>{guardianName || "responsável legal"}</strong>, autorizo o cadastro e processamento da biometria facial de <strong>{studentName}</strong> para fins exclusivos de controle de acesso e registro de presença na FlowFight Academy.
              </>
            ) : (
              <>
                Eu, <strong>{studentName}</strong>, autorizo o cadastro e processamento da minha biometria facial para fins exclusivos de controle de acesso e registro de presença na FlowFight Academy.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="bg-muted/30 p-4 border border-border/50 flex gap-3">
            <AlertCircle className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
            <div className="text-[11px] text-muted-foreground leading-normal space-y-2">
              <p className="font-bold uppercase">LGPD & Privacidade</p>
              <p>
                Dados biométricos são dados pessoais sensíveis. Este tratamento se baseia no seu
                consentimento específico e destacado.
              </p>
              {BIOMETRIC_TERM_ITEMS.map((item) => (
                <p key={item.title}>
                  <strong className="text-foreground">{item.title}.</strong> {item.text}
                </p>
              ))}
            </div>
          </div>

          <div className="flex items-start space-x-3 pt-2">
            <Checkbox 
              id="consent-check" 
              checked={accepted} 
              onCheckedChange={(checked) => setAccepted(checked === true)}
              className="mt-1"
            />
            <Label 
              htmlFor="consent-check" 
              className="text-xs font-medium leading-relaxed cursor-pointer"
            >
              Li o termo acima e consinto, de forma livre e informada, com o tratamento da biometria facial para as finalidades descritas.
            </Label>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onClose} className="rounded-none">
            Cancelar
          </Button>
          <Button 
            onClick={handleConfirm} 
            disabled={!accepted} 
            className="rounded-none px-8"
          >
            Continuar para Captura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
