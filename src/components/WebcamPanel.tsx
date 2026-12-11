import React from 'react';
import { Camera, AlertCircle, Loader2, Hand } from 'lucide-react';
import { STAGE_CONFIGS } from '../data/stageConfig';
import type { CameraStatus, GestureFrameState, Stage } from '../types/tree';

interface WebcamPanelProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  cameraStatus: CameraStatus;
  cameraError: string | null;
  stage: Stage;
  gestureState: GestureFrameState;
  cleanMode: boolean;
  onStartCamera: () => void;
}

export const WebcamPanel: React.FC<WebcamPanelProps> = ({
  videoRef,
  overlayCanvasRef,
  cameraStatus,
  cameraError,
  stage,
  gestureState,
  cleanMode,
  onStartCamera,
}) => {
  const stageCfg = STAGE_CONFIGS[stage];
  const progress = gestureState.holdProgress;
  const isHolding = progress > 0.02;
  const isReset = gestureState.isResetHold;

  // Micro SVG ring math
  const ringR = 8;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - progress);

  const hintLabel = isReset
    ? 'Holding both fists low to reset...'
    : stageCfg.nextGesturePrompt;

  return (
    <section
      aria-label="Live webcam hand tracking"
      className="relative h-[40%] w-full shrink-0 overflow-hidden bg-[#050811] border-b border-white/[0.09]"
    >
      {/* Mirrored webcam video */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`h-full w-full object-cover -scale-x-100 transition-opacity duration-300 ${
          cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Glowing 21-point hand skeleton overlay canvas */}
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Subtle top & bottom contrast scrims for crisp readability */}
      {cameraStatus === 'active' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#050811]/85 via-[#050811]/30 to-transparent"
        />
      )}

      {/* Idle / Loading / Error states when webcam is not active */}
      {cameraStatus !== 'active' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-[radial-gradient(ellipse_at_center,_rgba(24,42,74,0.34)_0%,_rgba(5,8,17,0.96)_72%)]">
          {cameraStatus === 'loading' && (
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="h-6 w-6 animate-spin text-cyan-300" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-100">Starting hand tracker</p>
                <p className="text-xs text-slate-400">
                  Loading MediaPipe 21-point landmark model
                </p>
              </div>
            </div>
          )}

          {cameraStatus === 'error' && (
            <div className="flex max-w-[290px] flex-col items-center gap-3">
              <AlertCircle className="h-6 w-6 text-rose-400" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-100">Camera unavailable</p>
                <p className="text-xs leading-relaxed text-slate-400">
                  {cameraError || 'Permission was denied or no camera was detected.'}
                </p>
              </div>
              {!cleanMode && (
                <button
                  type="button"
                  onClick={onStartCamera}
                  className="mt-1 inline-flex items-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-xs font-medium text-slate-100 border border-white/15 hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Retry Camera
                </button>
              )}
            </div>
          )}

          {cameraStatus === 'idle' && (
            <div className="flex max-w-[280px] flex-col items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-cyan-300">
                <Hand className="h-5 w-5" />
              </div>
              {!cleanMode && (
                <>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold tracking-tight text-slate-100">
                      Hand-Gesture Christmas Tree
                    </p>
                    <p className="text-xs leading-relaxed text-slate-400">
                      Enable your camera to sculpt each stage with hand gestures, or use steps 1–4 below.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onStartCamera}
                    className="mt-1 inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Start Camera
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Subtle Gesture Hint + Hold Progress Ring (hidden in Clean Recording Mode) */}
      {!cleanMode && cameraStatus === 'active' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex items-center justify-between px-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Compact SVG Gesture Hold Ring */}
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              className="shrink-0 -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="10"
                cy="10"
                r={ringR}
                fill="none"
                stroke="rgba(255,255,255,0.18)"
                strokeWidth="2"
              />
              <circle
                cx="10"
                cy="10"
                r={ringR}
                fill="none"
                stroke={isReset ? '#fb7185' : '#67e8f9'}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <span className="truncate text-[11.5px] font-medium tracking-[0.01em] text-slate-100/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
              {hintLabel}
            </span>
          </div>

          <span className="ml-2 shrink-0 font-mono text-[10.5px] tabular-nums text-slate-300/80">
            {gestureState.handCount > 0
              ? `${gestureState.handCount} ${gestureState.handCount === 1 ? 'hand' : 'hands'}`
              : 'no hands'}
          </span>
        </div>
      )}

      {/* Bottom edge glowing hold-progress bar (clean even in Recording Mode when holding) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/[0.06]"
      >
        <div
          className={`h-full origin-left transition-opacity duration-150 ${
            isHolding ? 'opacity-100' : 'opacity-0'
          } ${
            isReset
              ? 'bg-gradient-to-r from-rose-500 via-pink-400 to-amber-300 shadow-[0_0_12px_rgba(251,113,133,0.9)]'
              : 'bg-gradient-to-r from-cyan-400 via-sky-200 to-white shadow-[0_0_12px_rgba(103,232,249,0.95)]'
          }`}
          style={{
            transform: `scaleX(${Math.max(0, Math.min(1, progress))})`,
          }}
        />
      </div>
    </section>
  );
};
