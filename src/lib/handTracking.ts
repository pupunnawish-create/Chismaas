import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { Point3D, SmoothedHand } from '../types/tree';

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

/** Standard 21-point MediaPipe hand skeleton bone connections */
export const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  // Thumb
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  // Index
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  // Middle
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  // Ring
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  // Pinky
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  // Palm arch
  [5, 9],
  [9, 13],
  [13, 17],
];

const FINGERTIP_INDICES = new Set([4, 8, 12, 16, 20]);

let landmarkerPromise: Promise<{ landmarker: HandLandmarker; delegate: 'GPU' | 'CPU' }> | null =
  null;

/**
 * Loads MediaPipe HandLandmarker once with GPU delegate and automatic CPU fallback.
 */
export async function getHandLandmarker(): Promise<{
  landmarker: HandLandmarker;
  delegate: 'GPU' | 'CPU';
}> {
  if (landmarkerPromise) return landmarkerPromise;

  landmarkerPromise = (async () => {
    const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);

    try {
      const landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: HAND_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
      return { landmarker, delegate: 'GPU' as const };
    } catch {
      const landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: HAND_MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
      return { landmarker, delegate: 'CPU' as const };
    }
  })().catch((err) => {
    // Reset cached promise on failure so the user can retry cleanly
    landmarkerPromise = null;
    throw err;
  });

  return landmarkerPromise;
}

/**
 * Temporal landmark smoother with stable nearest-wrist hand matching so
 * up to 2 hands track fluidly without jitter or ID swapping.
 */
export class LandmarkSmoother {
  private tracks: { id: number; landmarks: Point3D[]; lastSeenMs: number }[] = [];
  private nextId = 1;
  private readonly alpha: number;
  private readonly holdMissingMs: number;

  constructor(alpha = 0.45, holdMissingMs = 110) {
    this.alpha = alpha;
    this.holdMissingMs = holdMissingMs;
  }

  public reset(): void {
    this.tracks = [];
  }

  public update(rawHands: Point3D[][], nowMs: number): SmoothedHand[] {
    const usedTrackIndices = new Set<number>();
    const nextTracks: { id: number; landmarks: Point3D[]; lastSeenMs: number }[] = [];

    for (const raw of rawHands) {
      if (raw.length < 21) continue;
      const wrist = raw[0];

      // Match to nearest existing track
      let bestIdx = -1;
      let bestDist = 0.28;
      for (let i = 0; i < this.tracks.length; i++) {
        if (usedTrackIndices.has(i)) continue;
        const prevWrist = this.tracks[i].landmarks[0];
        const d = Math.hypot(wrist.x - prevWrist.x, wrist.y - prevWrist.y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }

      if (bestIdx !== -1) {
        usedTrackIndices.add(bestIdx);
        const prev = this.tracks[bestIdx];
        const smoothed: Point3D[] = raw.map((pt, k) => {
          const old = prev.landmarks[k];
          return {
            x: old.x + (pt.x - old.x) * this.alpha,
            y: old.y + (pt.y - old.y) * this.alpha,
            z: old.z + (pt.z - old.z) * this.alpha,
          };
        });
        nextTracks.push({ id: prev.id, landmarks: smoothed, lastSeenMs: nowMs });
      } else {
        nextTracks.push({
          id: this.nextId++,
          landmarks: raw.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z })),
          lastSeenMs: nowMs,
        });
      }
    }

    // Keep recently seen tracks briefly to prevent 1-frame flicker
    for (let i = 0; i < this.tracks.length; i++) {
      if (!usedTrackIndices.has(i) && nowMs - this.tracks[i].lastSeenMs <= this.holdMissingMs) {
        nextTracks.push(this.tracks[i]);
      }
    }

    this.tracks = nextTracks.slice(0, 2);
    return this.tracks.map((tr) => ({ id: tr.id, landmarks: tr.landmarks }));
  }
}

/**
 * Projects normalized MediaPipe landmark coords onto a mirrored `object-cover` canvas
 * and draws glowing white hand skeletons with bright joint dots.
 */
export function drawGlowingHandSkeletons(
  ctx: CanvasRenderingContext2D,
  hands: SmoothedHand[],
  canvasWidth: number,
  canvasHeight: number,
  videoWidth: number,
  videoHeight: number,
  highlightPinch: boolean
): void {
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  if (hands.length === 0 || videoWidth <= 0 || videoHeight <= 0) return;

  // Match CSS `object-cover` scale and crop offset
  const videoAspect = videoWidth / videoHeight;
  const canvasAspect = canvasWidth / canvasHeight;

  let drawW = canvasWidth;
  let drawH = canvasHeight;
  let offsetX = 0;
  let offsetY = 0;

  if (videoAspect > canvasAspect) {
    drawH = canvasHeight;
    drawW = canvasHeight * videoAspect;
    offsetX = (canvasWidth - drawW) * 0.5;
  } else {
    drawW = canvasWidth;
    drawH = canvasWidth / videoAspect;
    offsetY = (canvasHeight - drawH) * 0.5;
  }

  // Mirror X horizontally to match `scaleX(-1)` webcam video
  const mapPoint = (pt: Point3D) => ({
    x: offsetX + (1 - pt.x) * drawW,
    y: offsetY + pt.y * drawH,
  });

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const hand of hands) {
    const pts = hand.landmarks.map(mapPoint);

    // 1) Soft outer atmospheric glow bones
    ctx.strokeStyle = 'rgba(215, 245, 255, 0.35)';
    ctx.lineWidth = 4.2;
    ctx.shadowColor = 'rgba(165, 232, 255, 0.9)';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    }
    ctx.stroke();

    // 2) Crisp glowing white core bones
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 1.8;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.95)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    }
    ctx.stroke();

    // Optional subtle golden highlight bridge between thumb & index during pinch
    if (highlightPinch) {
      const thumb = pts[4];
      const index = pts[8];
      const d = Math.hypot(thumb.x - index.x, thumb.y - index.y);
      if (d < 54) {
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.95)';
        ctx.lineWidth = 2.4;
        ctx.shadowColor = 'rgba(251, 191, 36, 0.95)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(thumb.x, thumb.y);
        ctx.lineTo(index.x, index.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3) Bright glowing 21 joint dots
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const isTip = FINGERTIP_INDICES.has(i);
      const isWrist = i === 0;
      const radius = isTip ? 4.1 : isWrist ? 4.4 : 2.8;

      ctx.shadowColor = isTip ? 'rgba(186, 244, 255, 1)' : 'rgba(255, 255, 255, 0.92)';
      ctx.shadowBlur = isTip ? 14 : 9;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
