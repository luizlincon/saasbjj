import type { FaceDetector } from "@mediapipe/tasks-vision";
import type { DeteccaoRosto } from "@/lib/guia-rosto";

/**
 * Detector de rosto rodando no próprio aparelho (MediaPipe BlazeFace): só diz ONDE está o rosto, para orientar o
 * aluno em tempo real. Não reconhece ninguém e nada sai do aparelho. O modelo é servido pelo próprio portal; o motor
 * (wasm) vem de uma versão fixa da biblioteca. Se não carregar, o cadastro segue só com o serviço de reconhecimento.
 */
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODELO = "/mediapipe/blaze_face_short_range.tflite";

let carga: Promise<FaceDetector | null> | null = null;

export function carregarDetector(): Promise<FaceDetector | null> {
  carga ??= (async () => {
    try {
      const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const visao = await FilesetResolver.forVisionTasks(WASM);
      const criar = (delegate: "GPU" | "CPU") =>
        FaceDetector.createFromOptions(visao, {
          baseOptions: { modelAssetPath: MODELO, delegate },
          runningMode: "IMAGE",
          minDetectionConfidence: 0.6,
        });
      try {
        return await criar("GPU");
      } catch {
        return await criar("CPU");
      }
    } catch (erro) {
      console.warn("[biometria] detector de rosto indisponível; seguindo só com o serviço de reconhecimento", erro);
      return null;
    }
  })();
  return carga;
}

/** Rostos do quadro: caixa em pixels e olhos/nariz normalizados (0 a 1). */
export function detectarRostos(detector: FaceDetector, quadro: HTMLCanvasElement): DeteccaoRosto[] {
  const { detections } = detector.detect(quadro);
  return detections.flatMap((d) => {
    const c = d.boundingBox;
    if (!c) return [];
    const caixa = { x: c.originX, y: c.originY, largura: c.width, altura: c.height };
    const k = d.keypoints;
    // BlazeFace: 0 e 1 = olhos, 2 = ponta do nariz. Ordena os olhos pela posição para não depender de "direito/esquerdo".
    if (k.length >= 3) {
      const olhos = [k[0]!, k[1]!].sort((p, q) => p.x - q.x);
      const a = olhos[0]!;
      const b = olhos[1]!;
      const n = k[2]!;
      return [{ caixa, pontos: { olhoEsquerdo: { x: a.x, y: a.y }, olhoDireito: { x: b.x, y: b.y }, nariz: { x: n.x, y: n.y } } }];
    }
    return [{ caixa }];
  });
}
