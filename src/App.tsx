import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlDrawer } from './components/ControlDrawer';
import { TreeViewport } from './components/TreeViewport';
import { WebcamPanel } from './components/WebcamPanel';
import { GestureStateMachine } from './lib/gestureRecognizer';
import {
  drawGlowingHandSkeletons,
  getHandLandmarker,
  LandmarkSmoother,
} from './lib/handTracking';
import type { TreeDotEngine } from './lib/treeEngine';
import type { CameraStatus, GestureFrameState, Stage, TelemetrySnapshot } from './types/tree';

const INITIAL_GESTURE_STATE: GestureFrameState = {
  activeGesture: 'none',
  holdProgress: 0,
  isResetHold: false,
  handCount: 0,
  palmHeightMod: 0,
  pinchSpinImpulse: 0,
  triggeredStage: null,
};

export default function App() {
  const [stage, setStage] = useState<Stage>(0);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cleanMode, setCleanMode] = useState(false);
  const [cleanToastVisible, setCleanToastVisible] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);

  const [gestureState, setGestureState] = useState<GestureFrameState>(INITIAL_GESTURE_STATE);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    rotationDeg: 0,
    activeDots: 480,
    fps: 60,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TreeDotEngine | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const trackingRafRef = useRef<number | null>(null);
  const stageRef = useRef<Stage>(stage);
  stageRef.current = stage;

  const smootherRef = useRef<LandmarkSmoother>(new LandmarkSmoother(0.45, 110));
  const gestureMachineRef = useRef<GestureStateMachine>(new GestureStateMachine());
  const cleanToastTimerRef = useRef<number | null>(null);

  const selectStage = useCallback((next: Stage) => {
    setStage(next);
    gestureMachineRef.current.resetHold();
    setGestureState((prev) => ({
      ...prev,
      activeGesture: 'none',
      holdProgress: 0,
      isResetHold: false,
      triggeredStage: null,
    }));
  }, []);

  const stopCamera = useCallback(() => {
    if (trackingRafRef.current !== null) {
      cancelAnimationFrame(trackingRafRef.current);
      trackingRafRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }

    const overlay = overlayCanvasRef.current;
    if (overlay) {
      const ctx = overlay.getContext('2d');
      ctx?.clearRect(0, 0, overlay.width, overlay.height);
    }

    smootherRef.current.reset();
    gestureMachineRef.current.resetHold();
    engineRef.current?.setHandModulation(0, 0);
    setGestureState(INITIAL_GESTURE_STATE);
    setCameraStatus('idle');
    setCameraError(null);
  }, []);

  const startCamera = useCallback(async () => {
    if (cameraStatus === 'loading') return;

    stopCamera();
    setCameraStatus('loading');
    setCameraError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus('error');
      setCameraError('Webcam API is not supported in this browser context.');
      return;
    }

    try {
      // Load MediaPipe HandLandmarker and request camera stream concurrently
      const [trackerResult, stream] = await Promise.all([
        getHandLandmarker(),
        navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        }),
      ]);

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      video.srcObject = stream;
      await video.play();
      setCameraStatus('active');

      const { landmarker } = trackerResult;
      let lastDetectMs = performance.now();
      let lastVideoTimestamp = -1;
      let lastUiPushMs = 0;

      const loop = (nowMs: number) => {
        const dtMs = Math.min(80, Math.max(4, nowMs - lastDetectMs));
        lastDetectMs = nowMs;

        const vid = videoRef.current;
        const canvas = overlayCanvasRef.current;

        if (vid && canvas && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
          // Keep overlay canvas crisp at device DPR
          const rect = canvas.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const targetW = Math.round(rect.width * dpr);
          const targetH = Math.round(rect.height * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          // MediaPipe requires strictly increasing video timestamps
          const tsMs = Math.max(Math.round(nowMs), lastVideoTimestamp + 1);
          lastVideoTimestamp = tsMs;

          let rawHands: { x: number; y: number; z: number }[][] = [];
          try {
            const result = landmarker.detectForVideo(vid, tsMs);
            if (result.landmarks && result.landmarks.length > 0) {
              rawHands = result.landmarks;
            }
          } catch {
            // Gracefully skip occasional transient frame decode hiccups
          }

          const smoothedHands = smootherRef.current.update(rawHands, nowMs);
          const gState = gestureMachineRef.current.evaluate(
            smoothedHands,
            stageRef.current,
            dtMs,
            nowMs
          );

          // Feed live hand modulation directly to the 60 FPS tree engine
          engineRef.current?.setHandModulation(gState.palmHeightMod, gState.pinchSpinImpulse);

          // Draw glowing soft white 21-point hand skeleton aligned to mirrored object-cover video
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(dpr, dpr);
            drawGlowingHandSkeletons(
              ctx,
              smoothedHands,
              rect.width,
              rect.height,
              vid.videoWidth,
              vid.videoHeight,
              stageRef.current === 2 || stageRef.current === 3
            );
            ctx.restore();
          }

          // Advance or reset stage if hold threshold completed
          if (gState.triggeredStage !== null) {
            setStage(gState.triggeredStage);
          }

          // Push HUD state at ~25Hz or immediately on stage trigger
          if (gState.triggeredStage !== null || nowMs - lastUiPushMs > 38) {
            lastUiPushMs = nowMs;
            setGestureState(gState);
          }
        }

        trackingRafRef.current = requestAnimationFrame(loop);
      };

      trackingRafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      stopCamera();
      setCameraStatus('error');
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Camera access was denied. Allow webcam permission or test with steps 1–4 below.'
          : err instanceof DOMException && err.name === 'NotFoundError'
            ? 'No webcam detected on this device. Test every stage using steps 1–4 below.'
            : err instanceof Error
              ? err.message
              : 'Unable to initialize camera or hand tracker.';
      setCameraError(msg);
    }
  }, [cameraStatus, stopCamera]);

  const toggleCamera = useCallback(() => {
    if (cameraStatus === 'active' || cameraStatus === 'loading') {
      stopCamera();
    } else {
      void startCamera();
    }
  }, [cameraStatus, startCamera, stopCamera]);

  const toggleCleanMode = useCallback((forceValue?: boolean) => {
    setCleanMode((prev) => {
      const next = typeof forceValue === 'boolean' ? forceValue : !prev;
      if (cleanToastTimerRef.current !== null) {
        window.clearTimeout(cleanToastTimerRef.current);
        cleanToastTimerRef.current = null;
      }
      if (next) {
        setCleanToastVisible(true);
        cleanToastTimerRef.current = window.setTimeout(() => {
          setCleanToastVisible(false);
        }, 2200);
      } else {
        setCleanToastVisible(false);
      }
      return next;
    });
  }, []);

  // Keyboard shortcuts: 1, 2, 3, 4, R (reset), C (clean mode), Escape (exit clean mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === '1') selectStage(1);
      else if (key === '2') selectStage(2);
      else if (key === '3') selectStage(3);
      else if (key === '4') selectStage(4);
      else if (key === 'r' || key === '0') selectStage(0);
      else if (key === 'c') toggleCleanMode();
      else if (key === 'escape') toggleCleanMode(false);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectStage, toggleCleanMode]);

  // Cleanup camera stream and timers on unmount
  useEffect(() => {
    return () => {
      if (cleanToastTimerRef.current !== null) {
        window.clearTimeout(cleanToastTimerRef.current);
      }
      stopCamera();
    };
  }, [stopCamera]);

  return (
    <main className="flex h-[100dvh] w-screen items-center justify-center bg-[#03050a] overflow-hidden">
      {/* Strict 9:16 Vertical Split-Screen Frame (full-bleed on mobile, centered on desktop) */}
      <div className="frame-9-16 relative flex flex-col overflow-hidden bg-[#070a12] sm:rounded-[24px] sm:border sm:border-white/[0.09] sm:shadow-[0_28px_90px_rgba(0,0,0,0.85)]">
        {/* Top ~40%: Live Mirrored Webcam + Glowing 21-Point Hand Skeleton */}
        <WebcamPanel
          videoRef={videoRef}
          overlayCanvasRef={overlayCanvasRef}
          cameraStatus={cameraStatus}
          cameraError={cameraError}
          stage={stage}
          gestureState={gestureState}
          cleanMode={cleanMode}
          onStartCamera={() => void startCamera()}
        />

        {/* Bottom ~60%: 3D Dot-Matrix LED Christmas Tree + Code Telemetry */}
        <TreeViewport
          stage={stage}
          telemetry={telemetry}
          onTelemetry={setTelemetry}
          engineRef={engineRef}
        />

        {/* Minimal Collapsible Control Drawer (completely hidden in Clean Recording Mode) */}
        {!cleanMode && (
          <ControlDrawer
            stage={stage}
            cameraStatus={cameraStatus}
            open={drawerOpen}
            onToggleOpen={() => setDrawerOpen((v) => !v)}
            onToggleCamera={toggleCamera}
            onSelectStage={selectStage}
            onEnableCleanMode={() => toggleCleanMode(true)}
          />
        )}

        {/* Invisible top-right exit tap zone during Clean Recording Mode */}
        {cleanMode && (
          <button
            type="button"
            onClick={() => toggleCleanMode(false)}
            aria-label="Exit Clean Recording Mode"
            className="absolute top-0 right-0 z-30 h-12 w-12 bg-transparent cursor-pointer"
          />
        )}

        {/* Brief auto-fading toast when entering Clean Recording Mode */}
        {cleanMode && cleanToastVisible && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-30 -translate-x-1/2 rounded-md bg-black/75 px-3 py-1.5 text-[11px] font-medium text-slate-200 backdrop-blur-sm whitespace-nowrap">
            Clean mode · Press C or tap top-right to exit
          </div>
        )}
      </div>
    </main>
  );
}
