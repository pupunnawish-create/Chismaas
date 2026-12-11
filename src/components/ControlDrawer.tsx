import React from 'react';
import { Camera, CameraOff, ChevronDown, SlidersHorizontal, RotateCcw, EyeOff } from 'lucide-react';
import type { CameraStatus, Stage } from '../types/tree';

interface ControlDrawerProps {
  stage: Stage;
  cameraStatus: CameraStatus;
  open: boolean;
  onToggleOpen: () => void;
  onToggleCamera: () => void;
  onSelectStage: (stage: Stage) => void;
  onEnableCleanMode: () => void;
}

const STEP_ITEMS: { stage: Stage; num: string; label: string }[] = [
  { stage: 1, num: '1', label: 'Base' },
  { stage: 2, num: '2', label: 'Tiers' },
  { stage: 3, num: '3', label: 'Decor' },
  { stage: 4, num: '4', label: 'Bloom' },
];

export const ControlDrawer: React.FC<ControlDrawerProps> = ({
  stage,
  cameraStatus,
  open,
  onToggleOpen,
  onToggleCamera,
  onSelectStage,
  onEnableCleanMode,
}) => {
  const isCamActive = cameraStatus === 'active' || cameraStatus === 'loading';

  if (!open) {
    return (
      <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onEnableCleanMode}
          title="Clean Recording Mode (C)"
          aria-label="Enable Clean Recording Mode"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-[#0b101d]/80 text-slate-300 backdrop-blur-md hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
        >
          <EyeOff className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Open controls"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b101d]/85 px-3 text-xs font-medium text-slate-100 backdrop-blur-md hover:bg-white/12 transition-colors cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" />
          <span>Controls</span>
        </button>
      </div>
    );
  }

  return (
    <div className="absolute inset-x-2.5 bottom-2.5 z-20 rounded-xl border border-white/[0.11] bg-[#0a0f1c]/90 p-2.5 backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
      {/* Top Action Row: Camera + Clean Recording Mode + Collapse */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleCamera}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              isCamActive
                ? 'bg-rose-500/15 text-rose-200 border border-rose-400/25 hover:bg-rose-500/25'
                : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
            }`}
          >
            {isCamActive ? (
              <>
                <CameraOff className="h-3.5 w-3.5" />
                <span>Stop Camera</span>
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" />
                <span>Start Camera</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onEnableCleanMode}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 text-[11.5px] font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            <EyeOff className="h-3.5 w-3.5 text-slate-300" />
            <span>Clean Mode</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Collapse controls"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.08] hover:text-slate-100 transition-colors cursor-pointer"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom Row: Manual Step Switcher 1-4 + Reset */}
      <div className="mt-2 grid grid-cols-5 gap-1.5">
        {STEP_ITEMS.map((item) => {
          const active = stage === item.stage;
          const reached = stage > item.stage;
          return (
            <button
              key={item.stage}
              type="button"
              onClick={() => onSelectStage(item.stage)}
              className={`flex h-9 flex-col items-center justify-center rounded-lg border text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-cyan-300/60 bg-cyan-400/20 text-cyan-100'
                  : reached
                    ? 'border-white/10 bg-white/[0.06] text-slate-200 hover:bg-white/10'
                    : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.07] hover:text-slate-200'
              }`}
            >
              <span className="font-mono text-[10px] leading-none opacity-75">{item.num}</span>
              <span className="mt-0.5 leading-none">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onSelectStage(0)}
          className={`flex h-9 flex-col items-center justify-center rounded-lg border text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
            stage === 0
              ? 'border-white/12 bg-white/[0.06] text-slate-300'
              : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-rose-400/35 hover:bg-rose-500/15 hover:text-rose-200'
          }`}
        >
          <RotateCcw className="h-3 w-3" />
          <span className="mt-0.5 leading-none">Reset</span>
        </button>
      </div>

      {/* Quiet keyboard hint */}
      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500 font-mono">
        <span>Keys 1–4 · R reset · C clean</span>
        <span className="tabular-nums">Stage {stage}/4</span>
      </div>
    </div>
  );
};
