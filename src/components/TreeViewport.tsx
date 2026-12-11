import React, { useEffect, useRef } from 'react';
import { STAGE_CONFIGS, type CodeToken } from '../data/stageConfig';
import { TreeDotEngine } from '../lib/treeEngine';
import type { Stage, TelemetrySnapshot } from '../types/tree';

interface TreeViewportProps {
  stage: Stage;
  telemetry: TelemetrySnapshot;
  onTelemetry: (snapshot: TelemetrySnapshot) => void;
  engineRef: React.MutableRefObject<TreeDotEngine | null>;
}

const TOKEN_CLASSES: Record<CodeToken['tone'], string> = {
  keyword: 'text-pink-400',
  fn: 'text-cyan-300',
  param: 'text-amber-200',
  op: 'text-slate-400',
  num: 'text-emerald-300',
  str: 'text-amber-300',
  ident: 'text-slate-200',
  comment: 'text-slate-500',
};

export const TreeViewport: React.FC<TreeViewportProps> = ({
  stage,
  telemetry,
  onTelemetry,
  engineRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onTelemetryRef = useRef(onTelemetry);
  onTelemetryRef.current = onTelemetry;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new TreeDotEngine(canvas, (snap) => {
      onTelemetryRef.current(snap);
    });
    engineRef.current = engine;
    engine.setStage(stage);
    engine.start();

    const ro = new ResizeObserver(() => {
      engine.resize();
    });
    ro.observe(canvas);

    return () => {
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setStage(stage);
  }, [stage, engineRef]);

  const stageCfg = STAGE_CONFIGS[stage];

  return (
    <section
      aria-label="3D Dot-Matrix Christmas Tree Viewport"
      className="relative h-[60%] w-full flex-1 overflow-hidden bg-[#070a12]"
    >
      {/* 60 FPS HTML5 2D Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Top Overlay Telemetry Bar (Code Snippet Left + Live Metrics Right) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 px-3.5 pt-3 pb-6 bg-gradient-to-b from-[#070a12]/90 via-[#070a12]/45 to-transparent">
        {/* Left: Live syntax-highlighted Python snippet for the active stage */}
        <pre className="font-mono text-[10px] sm:text-[10.5px] leading-[1.45] tracking-[-0.01em] text-slate-200 select-none overflow-hidden">
          {stageCfg.codeLines.map((line, lineIdx) => (
            <div key={`${stage}-${lineIdx}`} className="whitespace-pre">
              {line.map((tok, tokIdx) => (
                <span key={tokIdx} className={TOKEN_CLASSES[tok.tone]}>
                  {tok.text}
                </span>
              ))}
            </div>
          ))}
        </pre>

        {/* Right: Live rotation, dots count, and running • 60 fps */}
        <div className="shrink-0 text-right font-mono text-[10px] sm:text-[10.5px] leading-[1.48] tabular-nums text-slate-300/90 select-none">
          <div>
            <span className="text-slate-500">rotation </span>
            <span className="text-slate-100">{telemetry.rotationDeg}°</span>
          </div>
          <div>
            <span className="text-slate-500">dots </span>
            <span className="text-cyan-300">{telemetry.activeDots.toLocaleString()}</span>
          </div>
          <div className="flex items-center justify-end gap-1.5 text-emerald-300/95">
            <span>running</span>
            <span aria-hidden="true" className="text-slate-500">
              •
            </span>
            <span>{telemetry.fps} fps</span>
          </div>
        </div>
      </div>
    </section>
  );
};
