import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { ScanFace, LogOut, Info, Beaker, ShieldCheck, RefreshCw } from "lucide-react";
import { TerminalCamera, type RecognitionResult } from "@/components/biometrics/TerminalCamera";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/Logo";
import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useServerFn } from "@tanstack/react-start";
import { getEligibleFacialProfiles, logFacialAttempt, registerFacialAttendance } from "@/services/biometrics/recognition.functions";
import { generateFaceEmbedding, findMatch, detectAllFaces, loadFaceApiModels } from "@/services/biometrics/processor";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/terminal")({
  beforeLoad: async ({ context }) => {
    const { supabase } = context as any;
    const { data: { session } } = await supabase.auth.getSession();
    
    if (!session) {
      throw redirect({ to: "/auth" });
    }

    const { data: roleData } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', session.user.id)
      .single();

    const allowedRoles = ['admin_master', 'admin', 'teacher'];
    if (!roleData || !allowedRoles.includes(roleData.role)) {
      throw redirect({ to: "/auth" });
    }
  },
  head: () => ({
    meta: [
      { title: "Terminal de Recepção — Progressive BJJ" },
      { name: "description", content: "Terminal de recepção para a academia Progressive BJJ." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TerminalPage,
});

function TerminalPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [isLabMode, setIsLabMode] = useState(false);
  const [lastResult, setLastResult] = useState<RecognitionResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  
  const fetchProfilesFn = useServerFn(getEligibleFacialProfiles);
  const logAttemptFn = useServerFn(logFacialAttempt);
  const registerAttendanceFn = useServerFn(registerFacialAttendance);
  const cooldowns = useRef<Record<string, number>>({});

  const syncProfiles = async () => {
    try {
      const data = await fetchProfilesFn();
      setProfiles(data);
      setLastSync(new Date());
      console.log(`[Terminal] ${data.length} perfis sincronizados.`);
      return data.length;
    } catch (err) {
      toast.error("Erro ao sincronizar perfis.");
      return 0;
    }
  };

  
  // Carregar modelos e perfis ao entrar
  useEffect(() => {
    const init = async () => {
      try {
        await loadFaceApiModels();
        setModelsLoaded(true);
        await syncProfiles();
      } catch (err) {
        toast.error("Erro ao inicializar terminal biométrico.");
      }
    };
    init();

    // Polling passivo a cada 5 minutos
    const interval = setInterval(syncProfiles, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const handleFrame = async (canvas: HTMLCanvasElement) => {
    if (!modelsLoaded || isProcessing) return;

    setIsProcessing(true);
    const startTime = performance.now();

    try {
      // 1. Detecção de múltiplos rostos
      const allFaces = await detectAllFaces(canvas);
      const duration = Math.round(performance.now() - startTime);
      
      if (allFaces.length === 0) {
        setLastResult({ status: "no_face", timestamp: new Date() });
        // Log independente de isLabMode
        try {
          await logAttemptFn({
            data: {
              result: "no_face",
              inferenceDurationMs: duration,
              faceCount: 0,
              terminalId: "terminal-01"
            }
          });
        } catch (e) { console.error("Erro no log:", e); }
      } else if (allFaces.length > 1) {
        setLastResult({ status: "multiple_faces", timestamp: new Date() });
        try {
          await logAttemptFn({
            data: {
              result: "multiple_faces",
              inferenceDurationMs: duration,
              faceCount: allFaces.length,
              terminalId: "terminal-01"
            }
          });
        } catch (e) { console.error("Erro no log:", e); }
      } else {
        // 2. Um único rosto detectado - Gerar Embedding
        setLastResult({ status: "analyzing", timestamp: new Date() });
        const facialData = await generateFaceEmbedding(canvas);
        
        if (!facialData) {
          setLastResult({ status: "uncertain", timestamp: new Date() });
          try {
            await logAttemptFn({
              data: {
                result: "uncertain",
                inferenceDurationMs: Math.round(performance.now() - startTime),
                faceCount: 1,
                terminalId: "terminal-01",
                reason: "Embedding generation failed"
              }
            });
          } catch (e) { console.error("Erro no log:", e); }
        } else {
          // 3. Comparação (Local)
          const result = findMatch(facialData.descriptor, profiles, 0.6);
          const finalDuration = Math.round(performance.now() - startTime);

          if (result.status === 'MATCH' && result.match) {
            const { match } = result;
            const student = profiles.find(p => p.studentId === match.studentId);
            
            // 4. Cooldown e Registro de Presença
            const now = Date.now();
            const lastLog = cooldowns.current[match.studentId] || 0;
            
            if (now - lastLog > 10000) { // Cooldown de 10 segundos por aluno
              cooldowns.current[match.studentId] = now;
              
              const registration = await registerAttendanceFn({
                data: {
                  studentId: match.studentId,
                  similarity: match.similarity,
                  terminalId: "terminal-01"
                }
              });

              if (registration.success) {
                const recResult: RecognitionResult = {
                  status: "match",
                  studentName: student?.firstName || "Aluno",
                  similarity: match.similarity,
                  timestamp: new Date(),
                  message: registration.status === "ALREADY_PRESENT" ? "Presença já registrada" : "Presença registrada"
                };
                setLastResult(recResult);
                if (registration.status !== "ALREADY_PRESENT") {
                   toast.success(`Presença registrada: ${student?.firstName}`);
                }
              } else {
                setLastResult({ 
                  status: "uncertain", 
                  timestamp: new Date(),
                  message: registration.status === "FORA_DO_HORARIO" ? "Fora do horário do treino" : "Não elegível para presença"
                });
              }
            }

            // Log de auditoria (Agora sempre chamado, mas silencioso se falhar)
            try {
              console.log("[Terminal] Enviando log: match", { studentId: match.studentId, similarity: match.similarity });
              const logRes = await logAttemptFn({
                data: {
                  result: "match",
                  inferenceDurationMs: finalDuration,
                  faceCount: 1,
                  similarityScore: match.similarity,
                  studentId: match.studentId,
                  terminalId: "terminal-01"
                }
              });
              console.log("[Terminal] Resultado log match:", logRes);
            } catch (e) { console.error("Erro no log de auditoria:", e); }
          } else {
            // Diferenciar erros conforme auditoria
            const statusMap: Record<string, RecognitionResult['status']> = {
              'NO_PROFILES': 'no_profiles',
              'UNKNOWN': 'no_match'
            };
            
            setLastResult({ 
              status: statusMap[result.status] || "no_match", 
              timestamp: new Date() 
            });

            // Log de auditoria para falhas
            try {
              console.log("[Terminal] Enviando log: fail", { status: result.status, bestCandidate: result.bestCandidate?.studentId });
              const logRes = await logAttemptFn({
                data: {
                  result: result.status === 'UNKNOWN' ? "no_match" : "no_profiles",
                  inferenceDurationMs: finalDuration,
                  faceCount: 1,
                  terminalId: "terminal-01",
                  similarityScore: result.bestCandidate ? (1 - result.bestCandidate.distance) * 100 : undefined,
                  studentId: result.bestCandidate?.studentId,
                  reason: result.status === 'NO_PROFILES' ? "Nenhum perfil carregado" : "Threshold não atingido"
                }
              });
              console.log("[Terminal] Resultado log fail:", logRes);
            } catch (e) { console.error("Erro no log de auditoria:", e); }
          }
        }
      }
    } catch (err) {
      console.error("[Terminal] Erro no processamento facial:", err);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0D0D0F] text-[#F7F3EA] flex flex-col font-sans">
      {/* Header Minimalista */}
      <header className="h-20 border-b border-white/5 px-6 flex items-center justify-between bg-black/20 backdrop-blur-sm">
        <div className="flex items-center gap-4">
          <Logo variant="light" className="scale-90 origin-left" />
          <div className="h-6 w-px bg-white/10 hidden sm:block" />
          <div className="hidden sm:block">
             <h1 className="text-[10px] font-bold tracking-[0.2em] uppercase text-[#D7D3CA]">Terminal de Recepção</h1>
             <p className="text-[9px] text-[#6B6A70] uppercase tracking-widest mt-0.5">Progressive BJJ</p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex flex-col items-end mr-4">
             <span className="text-[9px] font-bold uppercase tracking-widest text-[#6B6A70]">
               Perfis: <span className="text-[#D7D3CA]">{profiles.length}</span>
             </span>
             {lastSync && (
               <span className="text-[8px] text-[#6B6A70] tracking-tighter">
                 Sinc: {lastSync.toLocaleTimeString()}
               </span>
             )}
          </div>

          <Button 
            variant="outline" 
            size="sm" 
            className="rounded-none border-white/10 text-[9px] font-bold uppercase tracking-widest h-8"
            onClick={syncProfiles}
          >
            <RefreshCw className="h-3 w-3 mr-2" />
            Atualizar
          </Button>

          <div className="flex items-center gap-3 bg-black/40 px-4 py-2 border border-white/5">
            <Switch 
              id="lab-mode" 
              checked={isLabMode} 
              onCheckedChange={setIsLabMode}
              className="data-[state=checked]:bg-accent"
            />
            <Label htmlFor="lab-mode" className="text-[9px] font-bold uppercase tracking-widest text-[#D7D3CA] cursor-pointer flex items-center gap-2">
              <Beaker className="h-3 w-3" />
              Modo Laboratório
            </Label>
          </div>

          <Button 
            variant="ghost" 
            size="sm" 
            className="rounded-none text-[#6B6A70] hover:text-[#F7F3EA] hover:bg-white/5"
            onClick={() => navigate({ to: "/painel" })}
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sair do Terminal
          </Button>
        </div>
      </header>

      {/* Main Content - Terminal */}
      <main className="flex-1 flex flex-col items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-4xl space-y-8 animate-in fade-in zoom-in-95 duration-700">
          {/* Instruções / Título central */}
          <div className="text-center space-y-2">
            <h2 className="font-display text-4xl sm:text-5xl tracking-tight text-[#F7F3EA]">Posicione-se</h2>
            <p className="text-[#6B6A70] text-sm uppercase tracking-[0.15em]">O sistema detectará seu rosto automaticamente</p>
          </div>

          {/* Container da Câmera */}
          <div className="relative group">
            <div className="absolute -inset-1 bg-gradient-to-b from-[#D7D3CA]/20 to-transparent blur opacity-25 group-hover:opacity-40 transition duration-1000"></div>
            <TerminalCamera 
              onFrame={handleFrame} 
              className="relative aspect-video w-full shadow-2xl border-white/10"
              isLabMode={isLabMode}
              lastResult={lastResult}
            />
          </div>

          {/* Rodapé de Segurança / LGPD */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pt-4">
            <div className="flex items-center gap-3 text-[#6B6A70]">
              <div className="bg-[#2A2A2E] p-2 rounded-full">
                <ScanFace className="h-5 w-5" />
              </div>
              <div className="text-left">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#D7D3CA]">Processamento Local</p>
                <p className="text-[9px] max-w-[200px] leading-relaxed">Privacidade garantida. Nenhuma imagem é armazenada permanentemente.</p>
              </div>
            </div>

            <div className="flex items-center gap-2 px-4 py-2 bg-[#2A2A2E]/50 border border-white/5 rounded-none">
               <Info className="h-3.5 w-3.5 text-accent" />
               <span className="text-[9px] font-bold tracking-widest uppercase text-accent">Terminal Seguro</span>
            </div>
          </div>
        </div>
      </main>

      {/* Footer Info */}
      <footer className="p-6 text-center">
         <p className="text-[9px] text-[#6B6A70] uppercase tracking-[0.3em]">Progressive BJJ · 2026</p>
      </footer>
    </div>
  );
}
