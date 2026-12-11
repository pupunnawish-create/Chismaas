export type Stage = 0 | 1 | 2 | 3 | 4;

export type GestureKind =
  | 'none'
  | 'closed_fist'
  | 'open_palm_raised'
  | 'pinch'
  | 'wide_open_palms'
  | 'reset_fists_low';

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface SmoothedHand {
  id: number;
  landmarks: Point3D[];
}

export interface GestureFrameState {
  /** Which target gesture is currently being held (if any) */
  activeGesture: GestureKind;
  /** Progress from 0 to 1 for the current hold timer */
  holdProgress: number;
  /** Whether the hold is for resetting back to Stage 0 */
  isResetHold: boolean;
  /** Number of currently tracked hands (0, 1, or 2) */
  handCount: number;
  /** Live modulation from open palm vertical height (-1 to 1, centered ~0) */
  palmHeightMod: number;
  /** Live horizontal velocity from pinched hand(s) for extra ribbon spin */
  pinchSpinImpulse: number;
  /** Whether a stage transition just triggered on this frame */
  triggeredStage: Stage | null;
}

export interface TelemetrySnapshot {
  rotationDeg: number;
  activeDots: number;
  fps: number;
}

export type CameraStatus = 'idle' | 'loading' | 'active' | 'error';
