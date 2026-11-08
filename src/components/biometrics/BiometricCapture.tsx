import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, RotateCcw, ScanFace } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TerminalCamera } from "./TerminalCamera";
import { avaliarQuadro, DICA_CADASTRO } from "@/lib/biometria-quadro";
import { avaliarRosto, movimento, type CaixaRosto } from "@/lib/guia-rosto";
import { carregarDetector, detectarRostos } from "./detector-rosto";
import { cn } from "@/lib/utils";

/** Resultado de UMA tentativa de cadastro com um quadro. */
export type ResultadoTentativa =
  | { ok: true }
  | { ok: false; continuar: true; codigo: string }
  | { ok: false; continuar: false; mensagem: string };

interface BiometricCaptureProps {
  studentName: string;
  /** Recebe um JPEG em base64 (SEM `data:`). A tela chama de novo, sozinha, enquanto o resultado for "continuar". */
  onTentar: (foto: string) => Promise<ResultadoTentativa>;
  onSucesso: () => void;
  onCancel: () => void;
}

/**
 * Cadastro de uma foto só, de frente, automático. Só captura quando o rosto está certo (tamanho, centro, de frente,
 * parado, com luz e nítido) E o serviço de reconhecimento aceita; enquanto isso, diz o que fazer.
 */
const INTERVALO_MS = 140;
const LIMITE_S = 45;
const LARGURA_ENVIO = 960;
const QUALIDADE_JPEG = 0.92;
/** Rosto bom e parado por ~0,5 s antes de capturar (evita foto tremida). */
const QUADROS_ESTAVEIS = 4;
const MOVIMENTO_MAX = 0.02;

type Fase = "lendo" | "sucesso" | "erro" | "tempo";

export function BiometricCapture({ studentName, onTentar, onSucesso, onCancel }: BiometricCaptureProps) {
  const [fase, setFase] = useState<Fase>("lendo");
  const [dica, setDica] = useState("Olhe para a câmera.");
  const [guiaOk, setGuiaOk] = useState(false);
  const [erro, setErro] = useState("");
  const [rodada, setRodada] = useState(0);
  const quadro = useRef<HTMLCanvasElement | null>(null);
  const onTentarRef = useRef(onTentar);
  onTentarRef.current = onTentar;
  const onSucessoRef = useRef(onSucesso);
  onSucessoRef.current = onSucesso;

  const aoReceberQuadro = useCallback((canvas: HTMLCanvasElement) => {
    quadro.current = canvas;
  }, []);

  useEffect(() => {
    if (fase !== "lendo") return;
    let vivo = true;
    let enviando = false;
    let estaveis = 0;
    let anterior: CaixaRosto | null = null;
    let detector: Awaited<ReturnType<typeof carregarDetector>> = null;
    const inicio = Date.now();

    void carregarDetector().then((d) => {
      if (vivo) detector = d;
    });

    const reduzir = (canvas: HTMLCanvasElement) => {
      const escala = Math.min(1, LARGURA_ENVIO / canvas.width);
      const w = Math.round(canvas.width * escala);
      const h = Math.round(canvas.height * escala);
      const mini = document.createElement("canvas");
      mini.width = w;
      mini.height = h;
      const ctx = mini.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(canvas, 0, 0, w, h);
      return { mini, ctx, w, h };
    };

    const enviar = async (mini: HTMLCanvasElement) => {
      enviando = true;
      try {
        const url = mini.toDataURL("image/jpeg", QUALIDADE_JPEG);
        const r = await onTentarRef.current(url.slice(url.indexOf(",") + 1));
        if (!vivo) return;
        if (r.ok) {
          setFase("sucesso");
          window.setTimeout(() => onSucessoRef.current(), 1100);
        } else if (r.continuar) {
          estaveis = 0;
          anterior = null;
          setGuiaOk(false);
          setDica(DICA_CADASTRO[r.codigo] ?? "Olhe para a câmera.");
        } else {
          setErro(r.mensagem);
          setFase("erro");
        }
      } catch (e) {
        if (!vivo) return;
        setErro(e instanceof Error ? e.message : "Não foi possível cadastrar.");
        setFase("erro");
      } finally {
        enviando = false;
      }
    };

    const passo = async () => {
      if (!vivo || enviando) return;
      if (Date.now() - inicio > LIMITE_S * 1000) {
        setFase("tempo");
        return;
      }
      const canvas = quadro.current;
      if (!canvas || canvas.width === 0) return;

      if (detector) {
        // Detector no aparelho: orienta em tempo real e só libera com rosto certo e parado.
        const rostos = detectarRostos(detector, canvas);
        const g = avaliarRosto(rostos, canvas.width, canvas.height);
        const caixa = rostos.length === 1 ? rostos[0]!.caixa : null;
        setDica(g.texto);
        if (!g.ok || !caixa) {
          estaveis = 0;
          anterior = null;
          setGuiaOk(false);
          return;
        }
        setGuiaOk(true);
        const parado = anterior ? movimento(anterior, caixa, canvas.width) < MOVIMENTO_MAX : false;
        anterior = caixa;
        estaveis = parado ? estaveis + 1 : 0;
        if (estaveis < QUADROS_ESTAVEIS) return;
        const q = reduzir(canvas);
        if (!q) return;
        // O detector aceita rosto escuro ou tremido; o reconhecimento depois não: confere luz e nitidez do quadro final.
        const aval = avaliarQuadro(q.ctx.getImageData(0, 0, q.w, q.h).data, q.w, q.h);
        if (!aval.ok) {
          estaveis = 0;
          setGuiaOk(false);
          setDica(DICA_CADASTRO[aval.motivo ?? "escuro"] ?? "Olhe para a câmera.");
          return;
        }
        setDica("Lendo o rosto…");
        await enviar(q.mini);
        return;
      }

      // Sem detector (não carregou): filtro simples do quadro e orientação pelas recusas do serviço de reconhecimento.
      const q = reduzir(canvas);
      if (!q) return;
      const aval = avaliarQuadro(q.ctx.getImageData(0, 0, q.w, q.h).data, q.w, q.h);
      if (!aval.ok) {
        setDica(DICA_CADASTRO[aval.motivo ?? "escuro"] ?? "Olhe para a câmera.");
        return;
      }
      await enviar(q.mini);
    };

    const id = window.setInterval(() => void passo(), INTERVALO_MS);
    return () => {
      vivo = false;
      window.clearInterval(id);
    };
  }, [fase, rodada]);

  const tentarDeNovo = () => {
    setErro("");
    setDica("Olhe para a câmera.");
    setGuiaOk(false);
    setFase("lendo");
    setRodada((r) => r + 1);
  };

  const sucesso = fase === "sucesso";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-2xl uppercase tracking-wider">Cadastro facial</h3>
        <p className="text-sm text-muted-foreground">
          Cadastro de <span className="font-bold text-foreground">{studentName}</span>: uma leitura, de frente. É automático e só
          captura quando o rosto estiver certo.
        </p>
      </div>

      <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-border/50 bg-black">
        <TerminalCamera onFrame={aoReceberQuadro} intervalMs={120} forcarLado="user" className="aspect-[3/4] w-full" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div
            className={cn(
              "aspect-[3/4] w-[62%] rounded-[45%] border-[3px] transition-colors duration-300",
              sucesso || (fase === "lendo" && guiaOk)
                ? "border-emerald-400 shadow-[0_0_40px_rgba(52,211,153,0.5)]"
                : fase === "lendo"
                  ? "border-amber-300/80"
                  : "border-white/20",
            )}
          />
        </div>
        {sucesso && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 text-emerald-300">
            <CheckCircle2 className="h-20 w-20" />
            <p className="font-display text-xl uppercase tracking-widest">Rosto cadastrado</p>
          </div>
        )}
      </div>

      <div
        role="status"
        aria-live="polite"
        className={cn(
          "flex min-h-12 items-center justify-center gap-2 rounded-xl border p-3 text-center text-sm font-semibold",
          fase === "erro" || fase === "tempo"
            ? "border-destructive/30 bg-destructive/5 text-destructive"
            : sucesso
              ? "border-success/30 bg-success/5 text-success"
              : guiaOk
                ? "border-success/30 bg-success/5 text-success"
                : "border-amber-400/40 bg-amber-400/10 text-foreground",
        )}
      >
        {fase === "lendo" && <ScanFace className="h-4 w-4 shrink-0" />}
        {fase === "lendo" && dica}
        {sucesso && "Pronto! O aluno já pode usar o terminal facial."}
        {fase === "erro" && erro}
        {fase === "tempo" && "Não consegui ler o rosto. Veja a luz e a distância e tente de novo."}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button variant="outline" className="h-12 flex-1 rounded-xl text-xs uppercase tracking-widest" onClick={onCancel} disabled={sucesso}>
          {sucesso ? "Concluindo…" : "Cancelar"}
        </Button>
        {(fase === "erro" || fase === "tempo") && (
          <Button className="h-12 flex-1 rounded-xl text-xs uppercase tracking-widest" onClick={tentarDeNovo}>
            <RotateCcw className="mr-2 h-4 w-4" />
            Tentar de novo
          </Button>
        )}
        {fase === "lendo" && (
          <div className="flex h-12 flex-1 items-center justify-center gap-2 text-xs uppercase tracking-widest text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Aguardando rosto certo…
          </div>
        )}
      </div>

      <ul className="list-inside list-disc space-y-1 text-[11px] text-muted-foreground">
        <li>Use a luz da academia: é onde o terminal vai reconhecer o aluno.</li>
        <li>Rosto inteiro dentro do oval, de frente, sem óculos escuros ou boné.</li>
        <li>Só o aluno no quadro. O oval fica verde quando está certo.</li>
      </ul>
    </div>
  );
}
