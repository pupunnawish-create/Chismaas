import type { GestureFrameState, GestureKind, Point3D, SmoothedHand, Stage } from '../types/tree';

const HOLD_STAGE_MS = 700;
const HOLD_RESET_MS = 1500;
const POST_TRIGGER_COOLDOWN_MS = 650;

function dist2D(a: Point3D, b: Point3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function getPalmCenter(lms: Point3D[]): Point3D {
  const wrist = lms[0];
  const idx = lms[5];
  const mid = lms[9];
  const ring = lms[13];
  const pinky = lms[17];
  return {
    x: (wrist.x + idx.x + mid.x + ring.x + pinky.x) / 5,
    y: (wrist.y + idx.y + mid.y + ring.y + pinky.y) / 5,
    z: (wrist.z + idx.z + mid.z + ring.z + pinky.z) / 5,
  };
}

function getPalmScale(lms: Point3D[]): number {
  return Math.max(0.04, dist2D(lms[0], lms[9]));
}

/**
 * Evaluates how curled or extended the 4 main fingers are (scale-invariant).
 */
function analyzeFingers(lms: Point3D[]) {
  const wrist = lms[0];
  const palmCenter = getPalmCenter(lms);
  const scale = getPalmScale(lms);

  const pairs: [number, number, number][] = [
    [8, 6, 5],   // index tip, pip, mcp
    [12, 10, 9], // middle
    [16, 14, 13], // ring
    [20, 18, 17], // pinky
  ];

  let extendedCount = 0;
  let curledCount = 0;

  for (const [tipIdx, pipIdx] of pairs) {
    const tipToWrist = dist2D(lms[tipIdx], wrist);
    const pipToWrist = dist2D(lms[pipIdx], wrist);
    const tipToPalm = dist2D(lms[tipIdx], palmCenter);

    if (tipToWrist > pipToWrist * 1.18 && tipToPalm > scale * 0.92) {
      extendedCount++;
    }
    if (tipToWrist < pipToWrist * 1.14 || tipToPalm < scale * 0.88) {
      curledCount++;
    }
  }

  const thumbTipToIndexMcp = dist2D(lms[4], lms[5]) / scale;
  const thumbTipToPinkyMcp = dist2D(lms[4], lms[17]) / scale;
  const thumbExtended = thumbTipToPinkyMcp > 0.95 && thumbTipToIndexMcp > 0.48;
  const thumbTucked = thumbTipToIndexMcp < 0.82 || dist2D(lms[4], palmCenter) / scale < 0.95;

  const pinchDistNorm = dist2D(lms[4], lms[8]) / scale;

  return {
    extendedCount,
    curledCount,
    thumbExtended,
    thumbTucked,
    pinchDistNorm,
    wristY: wrist.y,
    wristX: wrist.x,
    scale,
  };
}

function isClosedFist(lms: Point3D[]): boolean {
  const f = analyzeFingers(lms);
  return f.curledCount >= 4 && f.extendedCount === 0 && f.thumbTucked;
}

function isOpenPalm(lms: Point3D[]): boolean {
  const f = analyzeFingers(lms);
  return f.extendedCount >= 4 && (f.thumbExtended || f.curledCount === 0);
}

function isOpenPalmRaised(lms: Point3D[]): boolean {
  const f = analyzeFingers(lms);
  // Fingers spread and wrist lifted above lower third of frame
  return isOpenPalm(lms) && f.wristY < 0.72;
}

function isPinch(lms: Point3D[]): boolean {
  const f = analyzeFingers(lms);
  // Thumb #4 and index #8 close together; reject tight closed fists
  const isFist = f.curledCount >= 4 && f.extendedCount === 0;
  return f.pinchDistNorm < 0.42 && !isFist;
}

/**
 * Stateful sequential 4-step gesture recognizer with temporal confidence smoothing
 * and hold timers (0.7s per stage trigger, 1.5s for both-fists-low reset).
 */
export class GestureStateMachine {
  private scores: Record<Exclude<GestureKind, 'none'>, number> = {
    closed_fist: 0,
    open_palm_raised: 0,
    pinch: 0,
    wide_open_palms: 0,
    reset_fists_low: 0,
  };

  private activeGesture: GestureKind = 'none';
  private holdAccumMs = 0;
  private cooldownUntilMs = 0;
  private prevPinchMirroredX: number | null = null;

  public resetHold(): void {
    this.activeGesture = 'none';
    this.holdAccumMs = 0;
    this.prevPinchMirroredX = null;
  }

  public evaluate(
    hands: SmoothedHand[],
    currentStage: Stage,
    dtMs: number,
    nowMs: number
  ): GestureFrameState {
    const handLms = hands.map((h) => h.landmarks);

    // 1) Raw instantaneous gesture detections
    const rawFist = handLms.some(isClosedFist);
    const rawOpenRaised = handLms.some(isOpenPalmRaised);
    const rawPinch = handLms.some(isPinch);

    let rawWideOpenPalms = false;
    let rawResetFistsLow = false;

    if (handLms.length === 2) {
      const [h0, h1] = handLms;
      const dx = Math.abs(h0[0].x - h1[0].x);
      const wristDist = dist2D(h0[0], h1[0]);

      if (isOpenPalm(h0) && isOpenPalm(h1) && dx > 0.45) {
        rawWideOpenPalms = true;
      }

      if (
        isClosedFist(h0) &&
        isClosedFist(h1) &&
        wristDist < 0.34 &&
        h0[0].y > 0.58 &&
        h1[0].y > 0.58
      ) {
        rawResetFistsLow = true;
      }
    }

    // 2) Temporal confidence smoothing (EMA so single-frame drops never flicker)
    const riseAlpha = 0.42;
    const fallAlpha = 0.24;
    const smoothScore = (prev: number, active: boolean) => {
      const target = active ? 1 : 0;
      const alpha = active ? riseAlpha : fallAlpha;
      return prev + (target - prev) * alpha;
    };

    this.scores.closed_fist = smoothScore(this.scores.closed_fist, rawFist);
    this.scores.open_palm_raised = smoothScore(this.scores.open_palm_raised, rawOpenRaised);
    this.scores.pinch = smoothScore(this.scores.pinch, rawPinch);
    this.scores.wide_open_palms = smoothScore(this.scores.wide_open_palms, rawWideOpenPalms);
    this.scores.reset_fists_low = smoothScore(this.scores.reset_fists_low, rawResetFistsLow);

    // 3) Live modulation signals for Stage 2 (vertical palm height) & Stage 3 (pinch horizontal spin)
    let palmHeightMod = 0;
    const openHands = handLms.filter(isOpenPalm);
    if (openHands.length > 0 && currentStage >= 2) {
      const avgWristY =
        openHands.reduce((sum, lms) => sum + lms[0].y, 0) / openHands.length;
      // Higher wrist (smaller y) => positive height boost; lower wrist => gentle dip
      palmHeightMod = Math.max(-1, Math.min(1, (0.55 - avgWristY) * 2.4));
    }

    let pinchSpinImpulse = 0;
    const pinchedHands = handLms.filter(isPinch);
    if (pinchedHands.length > 0 && currentStage >= 3) {
      // Average mirrored X position of pinch midpoints
      const avgMirroredX =
        pinchedHands.reduce((sum, lms) => {
          const midX = (lms[4].x + lms[8].x) * 0.5;
          return sum + (1 - midX);
        }, 0) / pinchedHands.length;

      if (this.prevPinchMirroredX !== null) {
        const dx = avgMirroredX - this.prevPinchMirroredX;
        if (Math.abs(dx) > 0.003) {
          pinchSpinImpulse = Math.max(-2.5, Math.min(2.5, dx * 48));
        }
      }
      this.prevPinchMirroredX = avgMirroredX;
    } else {
      this.prevPinchMirroredX = null;
    }

    // 4) Determine required next gesture or reset gesture
    let triggeredStage: Stage | null = null;
    let isResetHold = false;

    if (nowMs < this.cooldownUntilMs) {
      this.holdAccumMs = Math.max(0, this.holdAccumMs - dtMs * 2.5);
      return {
        activeGesture: 'none',
        holdProgress: 0,
        isResetHold: false,
        handCount: handLms.length,
        palmHeightMod,
        pinchSpinImpulse,
        triggeredStage: null,
      };
    }

    const threshold = 0.55;
    let candidateGesture: GestureKind = 'none';
    let requiredHoldMs = HOLD_STAGE_MS;
    let targetStage: Stage | null = null;

    // Reset trigger takes priority when Stage >= 1 and both fists held low & close
    if (currentStage >= 1 && this.scores.reset_fists_low >= threshold) {
      candidateGesture = 'reset_fists_low';
      requiredHoldMs = HOLD_RESET_MS;
      targetStage = 0;
      isResetHold = true;
    } else if (currentStage === 0 && this.scores.closed_fist >= threshold) {
      candidateGesture = 'closed_fist';
      requiredHoldMs = HOLD_STAGE_MS;
      targetStage = 1;
    } else if (currentStage === 1 && this.scores.open_palm_raised >= threshold) {
      candidateGesture = 'open_palm_raised';
      requiredHoldMs = HOLD_STAGE_MS;
      targetStage = 2;
    } else if (currentStage === 2 && this.scores.pinch >= threshold) {
      candidateGesture = 'pinch';
      requiredHoldMs = HOLD_STAGE_MS;
      targetStage = 3;
    } else if (currentStage === 3 && this.scores.wide_open_palms >= threshold) {
      candidateGesture = 'wide_open_palms';
      requiredHoldMs = HOLD_STAGE_MS;
      targetStage = 4;
    }

    if (candidateGesture !== 'none') {
      if (this.activeGesture !== candidateGesture) {
        this.activeGesture = candidateGesture;
        this.holdAccumMs = dtMs;
      } else {
        this.holdAccumMs += dtMs;
      }

      const holdProgress = Math.min(1, this.holdAccumMs / requiredHoldMs);
      if (holdProgress >= 1 && targetStage !== null) {
        triggeredStage = targetStage;
        this.holdAccumMs = 0;
        this.activeGesture = 'none';
        this.cooldownUntilMs = nowMs + POST_TRIGGER_COOLDOWN_MS;
      }

      return {
        activeGesture: candidateGesture,
        holdProgress,
        isResetHold,
        handCount: handLms.length,
        palmHeightMod,
        pinchSpinImpulse,
        triggeredStage,
      };
    }

    // Smooth decay when gesture released before completion
    if (this.holdAccumMs > 0) {
      this.holdAccumMs = Math.max(0, this.holdAccumMs - dtMs * 2.2);
      if (this.holdAccumMs === 0) {
        this.activeGesture = 'none';
      }
    }

    const decayDenom = this.activeGesture === 'reset_fists_low' ? HOLD_RESET_MS : HOLD_STAGE_MS;
    return {
      activeGesture: this.activeGesture,
      holdProgress: Math.min(1, this.holdAccumMs / decayDenom),
      isResetHold: this.activeGesture === 'reset_fists_low',
      handCount: handLms.length,
      palmHeightMod,
      pinchSpinImpulse,
      triggeredStage: null,
    };
  }
}
