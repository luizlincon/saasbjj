import * as faceapi from 'face-api.js';

let isModelLoaded = false;
const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';

/**
 * Carrega os modelos necessários para o reconhecimento facial.
 */
export async function loadFaceApiModels() {
  if (isModelLoaded) return;

  try {
    await Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ]);
    isModelLoaded = true;
    console.log('Modelos face-api.js carregados com sucesso.');
  } catch (err) {
    console.error('Erro ao carregar modelos face-api.js:', err);
    throw new Error('Falha ao inicializar motor de reconhecimento facial.');
  }
}

/**
 * Gera um embedding facial a partir de um canvas.
 */
export async function generateFaceEmbedding(canvas: HTMLCanvasElement) {
  if (!isModelLoaded) await loadFaceApiModels();

  // Detecta o rosto e gera o descritor
  // Usamos o menor tamanho de detecção possível para performance no terminal
  const detection = await faceapi
    .detectSingleFace(canvas)
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection) return null;

  return {
    descriptor: Array.from(detection.descriptor),
    detection: detection.detection,
  };
}

/**
 * Compara um descritor capturado com uma lista de perfis.
 */
export function findMatch(
  capturedDescriptor: number[],
  profiles: { studentId: string; descriptor: number[] }[],
  threshold: number = 0.6
) {
  if (profiles.length === 0) return { status: 'NO_PROFILES', match: null };

  const labeledDescriptors = profiles.map(
    (p) => new faceapi.LabeledFaceDescriptors(p.studentId, [new Float32Array(p.descriptor)])
  );

  const faceMatcher = new faceapi.FaceMatcher(labeledDescriptors, threshold);
  const bestMatch = faceMatcher.findBestMatch(new Float32Array(capturedDescriptor));

  if (bestMatch.label === 'unknown') {
    // Tenta encontrar o melhor candidato mesmo que abaixo do threshold para diagnóstico
    const allMatches = labeledDescriptors.map(ld => {
        const descriptor = ld.descriptors[0];
        if (!descriptor) return null;
        const dist = faceapi.euclideanDistance(new Float32Array(capturedDescriptor), descriptor);
        return { studentId: ld.label, distance: dist };
    }).filter((m): m is { studentId: string; distance: number } => m !== null);
    
    const sortedMatches = allMatches.sort((a, b) => a.distance - b.distance);
    const secondBest = sortedMatches[0];
    
    return { 
      status: 'UNKNOWN', 
      match: null,
      bestCandidate: secondBest ? { studentId: secondBest.studentId, distance: secondBest.distance } : null
    };
  }

  return {
    status: 'MATCH',
    match: {
      studentId: bestMatch.label,
      distance: bestMatch.distance,
      similarity: (1 - bestMatch.distance) * 100,
    },
    bestCandidate: null
  };
}

/**
 * Analisa a cena para múltiplos rostos.
 */
export async function detectAllFaces(canvas: HTMLCanvasElement) {
  if (!isModelLoaded) await loadFaceApiModels();
  const detections = await faceapi.detectAllFaces(canvas);
  return detections;
}
