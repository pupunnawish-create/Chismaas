import { generateLedTextDots, type TextDotPoint } from './dotFont';
import type { Stage, TelemetrySnapshot } from '../types/tree';

/**
 * Curated luxury holiday LED palette for pre-baked radial glow sprites.
 * Includes deep forest shadows, vibrant emeralds, frosted snow tips,
 * champagne gold, incandescent warm fairy lights, and jewel-toned ornaments.
 */
const PALETTE: string[] = [
  '#233b66', // 0: floor midnight slate blue
  '#395f9e', // 1: floor reflection blue
  '#ff2a85', // 2: neon rose-pink (base ring)
  '#ff85c8', // 3: soft orchid pink
  '#00e8ff', // 4: electric cyan (base ring)
  '#8cf7ff', // 5: crystal ice cyan
  '#065f46', // 6: deep spruce shadow
  '#059669', // 7: rich pine emerald
  '#10b981', // 8: luminous emerald
  '#34d399', // 9: bright mint needle
  '#a7f3d0', // 10: frosted emerald tip
  '#92400e', // 11: warm cedar trunk
  '#f59e0b', // 12: deep imperial gold
  '#fbbf24', // 13: warm ribbon gold
  '#fef08a', // 14: champagne fairy glow
  '#fffbeb', // 15: warm incandescent white
  '#ffffff', // 16: pure diamond white
  '#f43f5e', // 17: ruby jewel ornament
  '#fb923c', // 18: amber tangerine
  '#c084fc', // 19: amethyst violet
  '#38bdf8', // 20: sapphire sky ornament
  '#ec4899', // 21: magenta firework
  '#4ade80', // 22: aurora lime
  '#e0f2fe', // 23: frosted snow crystal
  '#fda4af', // 24: rose gold shimmer
];

const SPRITE_SIZE = 40;
const Z_BUCKETS = 256;
const MAX_RENDER_DOTS = 19000;

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface FloorDot {
  x: number;
  z: number;
  distNorm: number;
  colorIdx: number;
  size: number;
}

interface RingDot {
  angle: number;
  radius: number;
  yOffset: number;
  speed: number;
  colorIdx: number;
  size: number;
  phase: number;
  risingSpark: boolean;
}

interface PineDot {
  x: number;
  y: number;
  z: number;
  tierNorm: number;
  radiusNorm: number;
  colorIdx: number;
  size: number;
  phase: number;
  kind: 'trunk' | 'needle' | 'frost' | 'fairy';
}

interface OrnamentDot {
  x: number;
  y: number;
  z: number;
  colorIdx: number;
  size: number;
  phase: number;
  appearOrder: number;
  isCoreGlow: boolean;
}

interface RibbonDot {
  t: number;
  widthOffset: number;
  radialJitter: number;
  yJitter: number;
  colorIdx: number;
  size: number;
  phase: number;
  strand: 0 | 1; // 0 = primary champagne-gold silk, 1 = delicate iridescent counter-stream
}

interface StarDot {
  x: number;
  y: number;
  z: number;
  colorIdx: number;
  size: number;
  phase: number;
  isRay: boolean;
}

interface HaloDot {
  angle: number;
  radius: number;
  y: number;
  speed: number;
  colorIdx: number;
  size: number;
  phase: number;
  layer: number;
}

interface SnowDot {
  x: number;
  y: number;
  z: number;
  fallSpeed: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  size: number;
  colorIdx: number;
}

interface FireworkBurst {
  cx: number;
  cy: number;
  cz: number;
  age: number;
  duration: number;
  primaryColor: number;
  secondaryColor: number;
  sparks: {
    vx: number;
    vy: number;
    vz: number;
    size: number;
    useSecondary: boolean;
  }[];
}

export class TreeDotEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sprites: HTMLCanvasElement[] = [];

  private width = 360;
  private height = 480;
  private dpr = 1;

  // Geometry banks
  private floorDots: FloorDot[] = [];
  private ringDots: RingDot[] = [];
  private pineDots: PineDot[] = [];
  private ornamentDots: OrnamentDot[] = [];
  private ribbonDots: RibbonDot[] = [];
  private starDots: StarDot[] = [];
  private haloDots: HaloDot[] = [];
  private snowDots: SnowDot[] = [];
  private fireworks: FireworkBurst[] = [];
  private textDots: TextDotPoint[] = [];

  // Zero-GC typed buffers for O(N) depth bucket Z-sorting
  private projX = new Float32Array(MAX_RENDER_DOTS);
  private projY = new Float32Array(MAX_RENDER_DOTS);
  private projR = new Float32Array(MAX_RENDER_DOTS);
  private projA = new Float32Array(MAX_RENDER_DOTS);
  private projC = new Uint8Array(MAX_RENDER_DOTS);
  private bucketHead = new Int32Array(Z_BUCKETS);
  private dotNext = new Int32Array(MAX_RENDER_DOTS);
  private dotCount = 0;

  // Smooth stage progression weights (0..1)
  private targetStage: Stage = 0;
  private p1 = 0;
  private p2 = 0;
  private p3 = 0;
  private p4 = 0;

  // Live animation & hand modulation state
  private time = 0;
  private treeRotation = 0;
  private ribbonExtraAngle = 0;
  private ribbonSpinVelocity = 0;
  private targetPalmHeightMod = 0;
  private smoothedPalmHeightMod = 0;
  private treeOffsetX = 0;

  // Telemetry
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastTelemetryEmit = 0;
  private onTelemetry?: (snapshot: TelemetrySnapshot) => void;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private fireworkRng = createRng(987654);

  constructor(canvas: HTMLCanvasElement, onTelemetry?: (snapshot: TelemetrySnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('2D Canvas context unavailable');
    }
    this.ctx = ctx;
    this.onTelemetry = onTelemetry;

    this.buildSpriteAtlas();
    this.buildAllGeometry();
    this.resize();
  }

  public setStage(stage: Stage): void {
    this.targetStage = stage;
  }

  public setHandModulation(palmHeightMod: number, pinchSpinImpulse: number): void {
    this.targetPalmHeightMod = clamp(palmHeightMod, -1, 1);
    if (Math.abs(pinchSpinImpulse) > 0.001) {
      this.ribbonSpinVelocity = clamp(this.ribbonSpinVelocity + pinchSpinImpulse * 0.65, -7.5, 7.5);
    }
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastFrameMs) / 1000;
      this.lastFrameMs = now;
      const dt = clamp(rawDt, 0.001, 0.05);

      this.update(dt, now);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * Builds velvety multi-stop LED glow sprites: bright incandescent pinpoint core
   * surrounded by a smooth, saturated luminous halo for refined holiday bokeh.
   */
  private buildSpriteAtlas(): void {
    this.sprites = PALETTE.map((hex) => {
      const off = document.createElement('canvas');
      off.width = SPRITE_SIZE;
      off.height = SPRITE_SIZE;
      const g = off.getContext('2d')!;
      const half = SPRITE_SIZE / 2;

      const grad = g.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, '#ffffff');
      grad.addColorStop(0.16, this.mixWhite(hex, 0.45));
      grad.addColorStop(0.36, this.hexToRgba(hex, 0.85));
      grad.addColorStop(0.68, this.hexToRgba(hex, 0.24));
      grad.addColorStop(1.0, this.hexToRgba(hex, 0.0));

      g.fillStyle = grad;
      g.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      return off;
    });
  }

  private hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  private mixWhite(hex: string, ratio: number): string {
    const clean = hex.replace('#', '');
    const r = Math.round(parseInt(clean.slice(0, 2), 16) * (1 - ratio) + 255 * ratio);
    const g = Math.round(parseInt(clean.slice(2, 4), 16) * (1 - ratio) + 255 * ratio);
    const b = Math.round(parseInt(clean.slice(4, 6), 16) * (1 - ratio) + 255 * ratio);
    return `rgba(${r},${g},${b},1)`;
  }

  /**
   * Evaluates the sculpted silhouette radius of the 8-tier Christmas tree
   * at normalized height u (0 = base, 1 = apex) and azimuth angle.
   */
  private samplePineEnvelope(u: number, angle: number): { radius: number; droop: number; localInTier: number } {
    const tiers = 8;
    const tierFloat = u * tiers;
    const tierIdx = Math.min(tiers - 1, Math.floor(tierFloat));
    const localInTier = tierFloat - tierIdx; // 0 = bottom flared skirt of tier, 1 = tucked under next tier

    // Classic graceful concave-tapered spruce silhouette
    const overallCone = Math.pow(1 - u * 0.945, 0.92) * 128;
    // Pronounced layered evergreen bough overhang
    const boughFlare = 0.56 + Math.pow(1 - localInTier, 1.15) * 0.54;
    // Natural star-like bough lobes radiating around each tier
    const branchCount = 7 + Math.round((tiers - tierIdx) * 0.9);
    const phaseTwist = tierIdx * 1.45;
    const branchLobe = 0.84 + 0.21 * Math.cos(angle * branchCount + phaseTwist);
    const subTwig = 0.96 + 0.06 * Math.sin(angle * branchCount * 2.5 - tierIdx);

    const radius = Math.max(3.5, overallCone * boughFlare * branchLobe * subTwig);
    // Graceful downward bough sweep that gently curls slightly upward at the very tips
    const droop = -14 * (1 - u * 0.6) * (1 - localInTier * 0.45);
    return { radius, droop, localInTier };
  }

  private buildAllGeometry(): void {
    const rng = createRng(20251225);

    // 1) Perspective 3D dot-grid floor (~480 dots)
    const gridCount = 22;
    const gridExtent = 340;
    for (let ix = 0; ix < gridCount; ix++) {
      for (let iz = 0; iz < gridCount; iz++) {
        const fx = (ix / (gridCount - 1) - 0.5) * 2 * gridExtent;
        const fz = (iz / (gridCount - 1) - 0.5) * 2 * gridExtent;
        const dist = Math.hypot(fx, fz);
        if (dist > gridExtent * 1.05) continue;
        this.floorDots.push({
          x: fx,
          z: fz,
          distNorm: clamp(dist / gridExtent, 0, 1),
          colorIdx: (ix + iz) % 3 === 0 ? 1 : 0,
          size: 1.9 + (1 - clamp(dist / gridExtent, 0, 1)) * 1.1,
        });
      }
    }

    // 2) Stage 1: Neon pink & cyan rotating multi-track energy ring + rising sparks (~1,020 dots)
    const ringCount = 1020;
    for (let i = 0; i < ringCount; i++) {
      const risingSpark = i >= 880;
      const track = i % 4;
      const baseRadius = risingSpark
        ? 85 + rng() * 68
        : track === 0
          ? 94
          : track === 1
            ? 112
            : track === 2
              ? 128
              : 144;
      const angle = (i / ringCount) * Math.PI * 2 * 9 + rng() * 0.35;
      const radius = baseRadius + (rng() - 0.5) * (risingSpark ? 10 : 12);
      const isPink = risingSpark ? rng() > 0.5 : track % 2 === 0 ? i % 3 !== 0 : i % 3 === 0;
      const colorIdx = isPink ? (rng() > 0.32 ? 2 : 3) : (rng() > 0.32 ? 4 : 5);
      this.ringDots.push({
        angle,
        radius,
        yOffset: risingSpark ? rng() * 48 : (rng() - 0.35) * 9,
        speed: risingSpark
          ? 0.35 + rng() * 0.4
          : track % 2 === 0
            ? 0.62 + track * 0.13
            : -(0.48 + track * 0.1),
        colorIdx,
        size: risingSpark ? 2.0 + rng() * 1.6 : 2.5 + rng() * 2.2,
        phase: rng() * Math.PI * 2,
        risingSpark,
      });
    }

    // 3) Stage 2: Sculpted 8-tier luxury pine tree + frosted tips + warm fairy lights (~4,200 dots)
    const treeBaseY = 24;
    const treeTopY = 330;
    const totalHeight = treeTopY - treeBaseY;

    // 3A) Warm cedar trunk core (~210 dots)
    for (let i = 0; i < 210; i++) {
      const h = rng() * 78;
      const ang = rng() * Math.PI * 2;
      const rad = 6 + rng() * 10 * (1 - h / 115);
      this.pineDots.push({
        x: Math.cos(ang) * rad,
        y: h,
        z: Math.sin(ang) * rad,
        tierNorm: h / 330,
        radiusNorm: 0.15,
        colorIdx: 11,
        size: 2.4 + rng() * 1.4,
        phase: rng() * Math.PI * 2,
        kind: 'trunk',
      });
    }

    // 3B) Sculpted emerald pine boughs (~3,260 dots)
    for (let i = 0; i < 3260; i++) {
      const u = Math.pow(rng(), 0.76);
      const angle = rng() * Math.PI * 2;
      const env = this.samplePineEnvelope(u, angle);

      // Strong outer shell definition with layered volumetric depth inside
      const radialFill = Math.pow(rng(), 0.32);
      const r = env.radius * radialFill;
      // Graceful curved bough: droops mid-branch, lifts delicately at outer tip
      const curveLift = Math.pow(radialFill, 3.2) * 5.5;
      const y = treeBaseY + u * totalHeight + env.droop * Math.pow(radialFill, 1.5) + curveLift + (rng() - 0.5) * 3.5;

      let colorIdx = 8;
      if (radialFill < 0.52) {
        colorIdx = 6;
      } else if (radialFill < 0.78) {
        colorIdx = rng() > 0.35 ? 7 : 8;
      } else if (radialFill < 0.93) {
        colorIdx = rng() > 0.3 ? 8 : 9;
      } else {
        colorIdx = rng() > 0.35 ? 9 : 10;
      }

      this.pineDots.push({
        x: Math.cos(angle) * r,
        y: Math.max(10, y),
        z: Math.sin(angle) * r,
        tierNorm: clamp((y - treeBaseY) / totalHeight, 0, 1),
        radiusNorm: radialFill,
        colorIdx,
        size: 2.1 + radialFill * 1.85 + rng() * 0.85,
        phase: rng() * Math.PI * 2,
        kind: 'needle',
      });
    }

    // 3C) Delicate frosted snow-kissed bough rim highlights (~360 dots)
    for (let i = 0; i < 360; i++) {
      const u = Math.pow(rng(), 0.82);
      const angle = rng() * Math.PI * 2;
      const env = this.samplePineEnvelope(u, angle);
      const radialFill = 0.88 + rng() * 0.13;
      const r = env.radius * radialFill;
      const curveLift = Math.pow(radialFill, 3.2) * 5.5;
      const y = treeBaseY + u * totalHeight + env.droop * Math.pow(radialFill, 1.5) + curveLift + 2.2;

      this.pineDots.push({
        x: Math.cos(angle) * r,
        y: Math.max(14, y),
        z: Math.sin(angle) * r,
        tierNorm: clamp((y - treeBaseY) / totalHeight, 0, 1),
        radiusNorm: radialFill,
        colorIdx: rng() > 0.45 ? 23 : 10,
        size: 1.9 + rng() * 1.4,
        phase: rng() * Math.PI * 2,
        kind: 'frost',
      });
    }

    // 3D) Woven warm champagne micro-fairy lights nestled inside the branches (~370 dots)
    for (let i = 0; i < 370; i++) {
      const u = 0.04 + Math.pow(rng(), 0.82) * 0.92;
      const angle = rng() * Math.PI * 2;
      const env = this.samplePineEnvelope(u, angle);
      const radialFill = 0.68 + rng() * 0.31;
      const r = env.radius * radialFill;
      const y = treeBaseY + u * totalHeight + env.droop * Math.pow(radialFill, 1.5) + 1.5;

      this.pineDots.push({
        x: Math.cos(angle) * r,
        y: Math.max(16, y),
        z: Math.sin(angle) * r,
        tierNorm: clamp((y - treeBaseY) / totalHeight, 0, 1),
        radiusNorm: radialFill,
        colorIdx: rng() > 0.35 ? 14 : 15,
        size: 2.7 + rng() * 1.7,
        phase: rng() * Math.PI * 2,
        kind: 'fairy',
      });
    }

    // 4) Stage 3A: Jewel-toned glowing crystal ornaments hanging on outer tips (~1,080 dots across 42 baubles)
    const baubleColors = [17, 13, 20, 24, 19, 18, 4];
    const baubleCount = 42;
    const dotsPerBauble = 25;
    for (let b = 0; b < baubleCount; b++) {
      const u = 0.07 + (b / baubleCount) * 0.84;
      const angle = b * 2.39996 + (rng() - 0.5) * 0.18; // Golden angle distribution
      const env = this.samplePineEnvelope(u, angle);
      const r = env.radius * 0.97;
      const y = treeBaseY + u * totalHeight + env.droop * 0.92;
      const bx = Math.cos(angle) * r;
      const bz = Math.sin(angle) * r;
      const colorIdx = baubleColors[b % baubleColors.length];
      const baubleRad = 4.5 + (1 - u) * 2.6;

      // Soft central luminous bokeh core for jewel richness
      this.ornamentDots.push({
        x: bx,
        y,
        z: bz,
        colorIdx,
        size: baubleRad * 1.45,
        phase: b * 0.7,
        appearOrder: u,
        isCoreGlow: true,
      });

      for (let k = 0; k < dotsPerBauble; k++) {
        const phi = Math.acos(1 - (2 * (k + 0.5)) / dotsPerBauble);
        const theta = Math.PI * (1 + Math.sqrt(5)) * k;
        const ox = Math.sin(phi) * Math.cos(theta) * baubleRad;
        const oy = Math.cos(phi) * baubleRad;
        const oz = Math.sin(phi) * Math.sin(theta) * baubleRad;
        this.ornamentDots.push({
          x: bx + ox,
          y: y + oy,
          z: bz + oz,
          colorIdx: k < 2 ? 16 : colorIdx, // crisp white diamond specular highlight
          size: k < 2 ? 3.1 : 2.5 + rng() * 1.1,
          phase: b * 0.6 + k * 0.14,
          appearOrder: u,
          isCoreGlow: false,
        });
      }
    }

    // 5) Stage 3B: Dual-stream flowing champagne-gold & iridescent silk garland ribbon (~2,050 dots)
    const primaryRibbonCount = 1450;
    const secondaryRibbonCount = 600;
    const silkGoldPalette = [12, 13, 14, 15, 13, 24];
    const iridescencePalette = [4, 24, 19, 14, 5, 21];

    for (let i = 0; i < primaryRibbonCount; i++) {
      const t = i / primaryRibbonCount;
      const bandOffset = (rng() - 0.5) * 10.5;
      const edgeNorm = Math.abs(bandOffset) / 5.25;
      const colorIdx =
        edgeNorm < 0.42
          ? rng() > 0.35
            ? 14
            : 15
          : silkGoldPalette[Math.floor((t * 12 + rng() * 1.2) % silkGoldPalette.length)];
      this.ribbonDots.push({
        t,
        widthOffset: bandOffset,
        radialJitter: (rng() - 0.5) * 4.5,
        yJitter: (rng() - 0.5) * 3.2,
        colorIdx,
        size: 2.3 + (1 - edgeNorm) * 1.6 + rng() * 1.0,
        phase: rng() * Math.PI * 2,
        strand: 0,
      });
    }

    for (let i = 0; i < secondaryRibbonCount; i++) {
      const t = i / secondaryRibbonCount;
      const bandOffset = (rng() - 0.5) * 5.5;
      const colorIdx = iridescencePalette[Math.floor((t * 16 + rng()) % iridescencePalette.length)];
      this.ribbonDots.push({
        t,
        widthOffset: bandOffset,
        radialJitter: (rng() - 0.5) * 4.0,
        yJitter: (rng() - 0.5) * 2.8,
        colorIdx,
        size: 2.0 + rng() * 1.8,
        phase: rng() * Math.PI * 2,
        strand: 1,
      });
    }

    // 6) Stage 3C: Radiant faceted 3D apex Star + sparkling starburst rays (~740 dots)
    const starBodyCount = 580;
    const starOuter = 28;
    const starInner = 10.5;
    const starDepth = 10.5;
    for (let i = 0; i < starBodyCount; i++) {
      const rayIdx = i % 10;
      const nextIdx = (rayIdx + 1) % 10;
      const a0 = (rayIdx * Math.PI) / 5 + Math.PI / 2;
      const a1 = (nextIdx * Math.PI) / 5 + Math.PI / 2;
      const r0 = rayIdx % 2 === 0 ? starOuter : starInner;
      const r1 = nextIdx % 2 === 0 ? starOuter : starInner;

      const x0 = Math.cos(a0) * r0;
      const y0 = Math.sin(a0) * r0;
      const x1 = Math.cos(a1) * r1;
      const y1 = Math.sin(a1) * r1;
      const side = i % 2 === 0 ? 1 : -1;

      let u1 = rng();
      let u2 = rng();
      if (u1 + u2 > 1) {
        u1 = 1 - u1;
        u2 = 1 - u2;
      }
      const wCenter = 1 - u1 - u2;
      const sx = u1 * x0 + u2 * x1;
      const sy = u1 * y0 + u2 * y1;
      const sz = wCenter * starDepth * side;
      const dist = Math.hypot(sx, sy, sz);

      let colorIdx = 13;
      if (dist < 7.5) colorIdx = 16;
      else if (dist < 14.5) colorIdx = 15;
      else if (dist < 21) colorIdx = 14;
      else colorIdx = 13;

      this.starDots.push({
        x: sx,
        y: sy,
        z: sz,
        colorIdx,
        size: dist < 8 ? 4.2 : 2.6 + rng() * 1.9,
        phase: rng() * Math.PI * 2,
        isRay: false,
      });
    }

    // Radiant 8-beam luminous starflare spikes around the apex star (~160 dots)
    for (let ray = 0; ray < 8; ray++) {
      const ang = (ray * Math.PI) / 4;
      const maxLen = ray % 2 === 0 ? 48 : 32;
      for (let s = 1; s <= 20; s++) {
        const frac = s / 20;
        const dist = 6 + frac * maxLen;
        this.starDots.push({
          x: Math.cos(ang) * dist,
          y: Math.sin(ang) * dist,
          z: (rng() - 0.5) * 4,
          colorIdx: frac < 0.4 ? 16 : frac < 0.75 ? 14 : 13,
          size: (1 - frac * 0.72) * 3.4,
          phase: ray * 0.8 + frac * 3,
          isRay: true,
        });
      }
    }

    // 7) Stage 4A: Expanded rainbow orbital halo & rising golden stardust aura (~1,950 dots)
    const rainbowCols = [17, 18, 14, 22, 4, 20, 19, 21];
    const haloCount = 1950;
    for (let i = 0; i < haloCount; i++) {
      const layer = i % 5;
      const angle = rng() * Math.PI * 2;
      let radius: number;
      let y: number;
      let speed: number;

      if (layer < 2) {
        radius = 154 + layer * 24 + (rng() - 0.5) * 18;
        y = 8 + rng() * 32;
        speed = layer === 0 ? 0.55 : -0.42;
      } else if (layer < 4) {
        const hNorm = rng();
        radius = 136 + (1 - hNorm) * 48 + (rng() - 0.5) * 16;
        y = 45 + hNorm * 275;
        speed = layer === 2 ? 0.38 : -0.32;
      } else {
        radius = 36 + rng() * 160;
        y = rng() * 365;
        speed = 0.25 + rng() * 0.25;
      }

      const colorIdx =
        layer === 4 && rng() > 0.45
          ? 14
          : rainbowCols[Math.floor(((angle / (Math.PI * 2)) * rainbowCols.length + layer) % rainbowCols.length)];
      this.haloDots.push({
        angle,
        radius,
        y,
        speed,
        colorIdx,
        size: 2.2 + rng() * 2.2,
        phase: rng() * Math.PI * 2,
        layer,
      });
    }

    // 8) Stage 4B: Falling 3D crystalline snow particles (~960 dots)
    for (let i = 0; i < 960; i++) {
      this.snowDots.push({
        x: (rng() - 0.5) * 530,
        y: rng() * 440,
        z: (rng() - 0.5) * 470,
        fallSpeed: 20 + rng() * 34,
        swayAmp: 10 + rng() * 18,
        swayFreq: 0.6 + rng() * 1.1,
        phase: rng() * Math.PI * 2,
        size: 1.7 + rng() * 2.2,
        colorIdx: rng() > 0.35 ? 16 : 23,
      });
    }

    // 9) Stage 4C: 6 concurrent 3D dot-matrix fireworks (6 * 320 = 1,920 dots)
    for (let f = 0; f < 6; f++) {
      this.fireworks.push(this.createFireworkBurst((f / 6) * 2.8));
    }

    // 10) Stage 4D: Glowing 3D LED dot-matrix "MERRY CHRISTMAS!" beside the tree crown
    this.textDots = generateLedTextDots(
      ['MERRY', 'CHRISTMAS!'],
      24,
      258,
      -12,
      2.3,
      10
    );
  }

  private createFireworkBurst(initialAge = 0): FireworkBurst {
    const rng = this.fireworkRng;
    const fireworkPalettes: [number, number][] = [
      [21, 4],  // magenta + cyan
      [13, 14], // gold + champagne
      [17, 18], // ruby + tangerine
      [20, 19], // sapphire + amethyst
      [22, 14], // aurora lime + champagne
      [24, 16], // rose gold + diamond white
    ];
    const [primaryColor, secondaryColor] =
      fireworkPalettes[Math.floor(rng() * fireworkPalettes.length)];

    const side = rng() > 0.45 ? -1 : 1;
    const cx = side * (95 + rng() * 115);
    const cy = 200 + rng() * 165;
    const cz = -110 - rng() * 140;

    const sparks: FireworkBurst['sparks'] = [];
    for (let i = 0; i < 320; i++) {
      const u = rng() * 2 - 1;
      const theta = rng() * Math.PI * 2;
      const rScale = Math.sqrt(1 - u * u);
      const speed = (i % 5 === 0 ? 0.52 : 0.92 + rng() * 0.26) * (62 + rng() * 44);
      sparks.push({
        vx: rScale * Math.cos(theta) * speed,
        vy: u * speed,
        vz: rScale * Math.sin(theta) * speed,
        size: 2.0 + rng() * 2.0,
        useSecondary: i % 3 === 0,
      });
    }

    return {
      cx,
      cy,
      cz,
      age: initialAge,
      duration: 2.2 + rng() * 0.9,
      primaryColor,
      secondaryColor,
      sparks,
    };
  }

  private update(dt: number, nowMs: number): void {
    this.time += dt;

    const t1 = this.targetStage >= 1 ? 1 : 0;
    const t2 = this.targetStage >= 2 ? 1 : 0;
    const t3 = this.targetStage >= 3 ? 1 : 0;
    const t4 = this.targetStage >= 4 ? 1 : 0;

    const upRate = 2.1;
    const downRate = 2.8;
    this.p1 += (t1 - this.p1) * Math.min(1, dt * (t1 > this.p1 ? upRate : downRate));
    this.p2 += (t2 - this.p2) * Math.min(1, dt * (t2 > this.p2 ? 1.45 : downRate));
    this.p3 += (t3 - this.p3) * Math.min(1, dt * (t3 > this.p3 ? 1.7 : downRate));
    this.p4 += (t4 - this.p4) * Math.min(1, dt * (t4 > this.p4 ? 1.55 : downRate));

    if (this.p1 < 0.001 && t1 === 0) this.p1 = 0;
    if (this.p2 < 0.001 && t2 === 0) this.p2 = 0;
    if (this.p3 < 0.001 && t3 === 0) this.p3 = 0;
    if (this.p4 < 0.001 && t4 === 0) this.p4 = 0;

    this.smoothedPalmHeightMod = lerp(
      this.smoothedPalmHeightMod,
      this.targetPalmHeightMod,
      Math.min(1, dt * 6.5)
    );

    this.ribbonSpinVelocity *= Math.pow(0.18, dt);
    this.ribbonExtraAngle += this.ribbonSpinVelocity * dt;

    const baseSpin = 0.34 + this.p4 * 0.14;
    this.treeRotation += (baseSpin + this.ribbonSpinVelocity * 0.25) * dt;

    const desiredOffsetX = -38 * this.p4;
    this.treeOffsetX = lerp(this.treeOffsetX, desiredOffsetX, Math.min(1, dt * 2.4));

    if (this.p4 > 0.01) {
      for (let i = 0; i < this.fireworks.length; i++) {
        const fw = this.fireworks[i];
        fw.age += dt;
        if (fw.age >= fw.duration) {
          this.fireworks[i] = this.createFireworkBurst(0);
        }
      }
    }

    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.4) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.onTelemetry && nowMs - this.lastTelemetryEmit > 80) {
      this.lastTelemetryEmit = nowMs;
      const deg = ((this.treeRotation * 180) / Math.PI) % 360;
      this.onTelemetry({
        rotationDeg: Math.round(deg < 0 ? deg + 360 : deg),
        activeDots: this.dotCount,
        fps: clamp(this.currentFps, 1, 120),
      });
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Rich midnight night-sky gradient backdrop (#070a12)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, '#050811');
    skyGrad.addColorStop(0.58, '#070b16');
    skyGrad.addColorStop(1, '#090e1c');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.59;
    const scale = Math.min(w, h) / 475;

    // Volumetric atmospheric glows (floor reflection + emerald/gold tree heart)
    if (this.p1 > 0.02 || this.p2 > 0.02) {
      const baseScreenX = cx + this.treeOffsetX * scale * 0.85;
      const floorScreenY = cy + 122 * scale;

      // Soft floor pool reflection beneath the ring & tree
      const floorGlow = ctx.createRadialGradient(
        baseScreenX,
        floorScreenY,
        0,
        baseScreenX,
        floorScreenY,
        145 * scale
      );
      floorGlow.addColorStop(
        0,
        this.p2 > 0.25
          ? `rgba(16, 185, 129, ${0.14 * this.p2})`
          : `rgba(255, 42, 133, ${0.14 * this.p1})`
      );
      floorGlow.addColorStop(0.5, `rgba(0, 232, 255, ${0.07 * this.p1})`);
      floorGlow.addColorStop(1, 'rgba(7, 10, 18, 0)');
      ctx.fillStyle = floorGlow;
      ctx.fillRect(0, 0, w, h);

      // Luminous body aura enveloping the pine silhouette
      if (this.p2 > 0.05) {
        const bodyY = cy - 30 * scale;
        const bodyGrad = ctx.createRadialGradient(
          baseScreenX,
          bodyY,
          0,
          baseScreenX,
          bodyY,
          (155 + this.p3 * 35 + this.p4 * 45) * scale
        );
        bodyGrad.addColorStop(0, `rgba(52, 211, 153, ${0.13 * this.p2})`);
        bodyGrad.addColorStop(0.45, `rgba(251, 191, 36, ${0.07 * this.p3 + 0.05 * this.p4})`);
        bodyGrad.addColorStop(1, 'rgba(7, 10, 18, 0)');
        ctx.fillStyle = bodyGrad;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // Camera projection parameters
    const fov = 560 * scale;
    const camDist = 660;
    const camY = 165;
    const pitch = -0.17;
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);

    const cosRot = Math.cos(this.treeRotation);
    const sinRot = Math.sin(this.treeRotation);

    this.bucketHead.fill(-1);
    this.dotCount = 0;

    const minDepth = 160;
    const maxDepth = 1150;
    const invDepthSpan = (Z_BUCKETS - 1) / (maxDepth - minDepth);

    const projectPoint = (wx: number, wy: number, wz: number) => {
      const dy = wy - camY;
      const ry = dy * cosPitch - wz * sinPitch;
      const rz = dy * sinPitch + wz * cosPitch + camDist;
      if (rz <= 40) return null;
      const persp = fov / rz;
      return { sx: cx + wx * persp, sy: cy - ry * persp, persp, rz };
    };

    const pushDot = (
      wx: number,
      wy: number,
      wz: number,
      radius: number,
      alpha: number,
      colorIdx: number
    ) => {
      if (this.dotCount >= MAX_RENDER_DOTS || alpha <= 0.02) return;

      const dy = wy - camY;
      const ry = dy * cosPitch - wz * sinPitch;
      const rz = dy * sinPitch + wz * cosPitch + camDist;
      if (rz <= 40) return;

      const persp = fov / rz;
      const sx = cx + wx * persp;
      const sy = cy - ry * persp;
      const sr = radius * persp * 1.22;

      if (sx < -28 || sx > w + 28 || sy < -28 || sy > h + 28) return;

      const idx = this.dotCount++;
      this.projX[idx] = sx;
      this.projY[idx] = sy;
      this.projR[idx] = sr < 1.25 ? 1.25 : sr > 26 ? 26 : sr;
      this.projA[idx] = alpha > 1 ? 1 : alpha;
      this.projC[idx] = colorIdx;

      const normalized = 1 - ((rz - minDepth) * invDepthSpan) / (Z_BUCKETS - 1);
      const bucket = clamp(Math.floor(normalized * (Z_BUCKETS - 1)), 0, Z_BUCKETS - 1);
      this.dotNext[idx] = this.bucketHead[bucket];
      this.bucketHead[bucket] = idx;
    };

    const t = this.time;
    const ox = this.treeOffsetX;

    // ---------------------------------------------------------
    // LAYER 0: Subtle 3D perspective dot-grid floor
    // ---------------------------------------------------------
    const floorCos = Math.cos(this.treeRotation * 0.22);
    const floorSin = Math.sin(this.treeRotation * 0.22);
    for (let i = 0; i < this.floorDots.length; i++) {
      const d = this.floorDots[i];
      const rx = d.x * floorCos - d.z * floorSin;
      const rz = d.x * floorSin + d.z * floorCos;
      const ripple = Math.sin(d.distNorm * 8 - t * 1.6) * 1.8 * (0.3 + this.p1 * 0.7);
      const fade = (1 - d.distNorm * 0.85) * (0.35 + this.p1 * 0.14);
      pushDot(rx + ox * 0.35, ripple, rz, d.size, fade, d.colorIdx);
    }

    // ---------------------------------------------------------
    // LAYER 1: Stage 1 — Neon Pink & Cyan Base Ring + Rising Sparks
    // ---------------------------------------------------------
    if (this.p1 > 0.005) {
      const e1 = smoothstep(0, 1, this.p1);
      const bloomBoost = 1 + this.p4 * 0.22;
      for (let i = 0; i < this.ringDots.length; i++) {
        const d = this.ringDots[i];
        const ang = d.angle + t * d.speed;
        const r = d.radius * (0.25 + 0.75 * e1) * (1 + this.p4 * 0.05);
        let wy: number;
        let alphaMul = 1;
        if (d.risingSpark) {
          const cycle = (d.yOffset + t * 22) % 54;
          wy = cycle * e1;
          alphaMul = smoothstep(0, 10, cycle) * (1 - smoothstep(34, 54, cycle)) * 0.85;
        } else {
          wy =
            d.yOffset * e1 +
            Math.sin(ang * 3 + t * 2.4 + d.phase) * 4.8 * e1 +
            (1 - e1) * -12;
        }
        const wx = Math.cos(ang) * r + ox;
        const wz = Math.sin(ang) * r;
        const pulse = 0.72 + 0.28 * Math.sin(t * 3.6 + d.phase);
        pushDot(wx, wy, wz, d.size * bloomBoost, e1 * pulse * alphaMul, d.colorIdx);
      }
    }

    // ---------------------------------------------------------
    // LAYER 2: Stage 2 — Sculpted 8-Tier Emerald Pine + Frosted Tips + Fairy Lights
    // ---------------------------------------------------------
    const heightScale = 1 + this.smoothedPalmHeightMod * 0.14;
    if (this.p2 > 0.005) {
      const bloomBoost = 1 + this.p4 * 0.18;
      for (let i = 0; i < this.pineDots.length; i++) {
        const d = this.pineDots[i];
        const dotAppear = smoothstep(d.tierNorm * 0.72, d.tierNorm * 0.72 + 0.28, this.p2);
        if (dotAppear <= 0.01) continue;

        const unfoldRadius = 0.16 + 0.84 * dotAppear;
        const sway = Math.sin(t * 1.8 + d.tierNorm * 4.5 + d.phase) * 1.45 * d.radiusNorm;
        const lx = d.x * unfoldRadius;
        const lz = d.z * unfoldRadius;
        const ly = d.y * (0.2 + 0.8 * dotAppear) * heightScale + sway;

        const rx = lx * cosRot - lz * sinRot + ox;
        const rz = lx * sinRot + lz * cosRot;

        let alpha: number;
        let radius = d.size * bloomBoost;
        if (d.kind === 'fairy') {
          // Twinkling warm champagne fairy lights woven inside the branches
          const twinkle = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 4.4 + d.phase * 2.3), 2);
          alpha = dotAppear * twinkle * (0.82 + this.p3 * 0.18);
          radius *= 0.85 + 0.45 * twinkle;
        } else if (d.kind === 'frost') {
          const glint = 0.58 + 0.42 * Math.sin(t * 2.6 + d.phase);
          alpha = dotAppear * glint * 0.75;
        } else if (d.kind === 'trunk') {
          alpha = dotAppear * 0.82;
        } else {
          const shimmer = 0.76 + 0.24 * Math.sin(t * 2.5 + d.phase);
          alpha = dotAppear * shimmer * 0.94;
        }

        pushDot(rx, ly, rz, radius, alpha, d.colorIdx);
      }
    }

    // ---------------------------------------------------------
    // LAYER 3: Stage 3 — Jewel Ornaments, Dual Silk Ribbon & Radiant Apex Star
    // ---------------------------------------------------------
    let starGlowScreen: { sx: number; sy: number; scale: number; alpha: number } | null = null;

    if (this.p3 > 0.005) {
      const bloomBoost = 1 + this.p4 * 0.24;

      // 3A: Jewel-toned crystal ornaments
      for (let i = 0; i < this.ornamentDots.length; i++) {
        const d = this.ornamentDots[i];
        const pop = smoothstep(d.appearOrder * 0.64, d.appearOrder * 0.64 + 0.36, this.p3);
        if (pop <= 0.01) continue;
        const rx = d.x * cosRot - d.z * sinRot + ox;
        const rz = d.x * sinRot + d.z * cosRot;
        const ly = d.y * heightScale;
        const twinkle = 0.74 + 0.26 * Math.sin(t * 4.0 + d.phase);
        const alpha = d.isCoreGlow ? pop * twinkle * 0.42 : pop * twinkle * 0.96;
        pushDot(rx, ly, rz, d.size * (0.45 + 0.55 * pop) * bloomBoost, alpha, d.colorIdx);
      }

      // 3B: Dual-stream flowing champagne-gold & iridescent silk garland ribbon
      const ribbonFlow = t * 0.22;
      const ribbonAngleOffset = this.treeRotation * 1.15 + this.ribbonExtraAngle;
      for (let i = 0; i < this.ribbonDots.length; i++) {
        const d = this.ribbonDots[i];
        const appear = smoothstep(d.t * 0.74, d.t * 0.74 + 0.26, this.p3);
        if (appear <= 0.01) continue;

        const u = (d.t + ribbonFlow * (d.strand === 0 ? 1 : 1.35)) % 1;
        const fadeEnds = smoothstep(0, 0.05, u) * (1 - smoothstep(0.94, 1, u));
        const turns = d.strand === 0 ? 5.5 : 4.5;
        const spiralAngle =
          (d.strand === 0 ? 1 : -1) * u * Math.PI * 2 * turns +
          ribbonAngleOffset * (d.strand === 0 ? 1 : 0.85) +
          (d.strand === 1 ? Math.PI : 0);

        const baseConeR = Math.pow(1 - u * 0.925, 0.92) * 130;
        const r = baseConeR + (d.strand === 0 ? 8 : 13) + d.radialJitter;
        const ly = (24 + u * 304 + d.widthOffset + d.yJitter) * heightScale;

        const wx = Math.cos(spiralAngle) * r + ox;
        const wz = Math.sin(spiralAngle) * r;
        const waveSparkle = 0.72 + 0.28 * Math.sin(t * 6.2 - u * 18 + d.phase);

        pushDot(
          wx,
          ly,
          wz,
          d.size * bloomBoost,
          appear * fadeEnds * waveSparkle * (d.strand === 0 ? 0.96 : 0.82),
          d.colorIdx
        );
      }

      // 3C: Radiant faceted 3D apex Star + starburst rays
      const starPop = smoothstep(0.26, 1.0, this.p3);
      if (starPop > 0.01) {
        const starY = 342 * heightScale + Math.sin(t * 2.4) * 2.4;
        const starScale = (0.2 + 0.8 * starPop) * (1 + this.p4 * 0.2);
        const starRot = -this.treeRotation * 1.45;
        const cs = Math.cos(starRot);
        const ss = Math.sin(starRot);

        const starProj = projectPoint(ox, starY, 0);
        if (starProj) {
          starGlowScreen = {
            sx: starProj.sx,
            sy: starProj.sy,
            scale: starProj.persp * starScale,
            alpha: starPop,
          };
        }

        for (let i = 0; i < this.starDots.length; i++) {
          const d = this.starDots[i];
          const sMul = d.isRay
            ? starScale * (0.82 + 0.24 * Math.sin(t * 3.8 + d.phase))
            : starScale;
          const sx = d.x * sMul;
          const sy = d.y * sMul;
          const sz = d.z * sMul;
          const rx = d.isRay ? sx + ox : sx * cs - sz * ss + ox;
          const rz = d.isRay ? sz : sx * ss + sz * cs;
          const pulse = 0.8 + 0.2 * Math.sin(t * 5.2 + d.phase);
          pushDot(
            rx,
            starY + sy,
            rz,
            d.size * (1 + this.p4 * 0.22),
            starPop * pulse * (d.isRay ? 0.78 : 1),
            d.colorIdx
          );
        }
      }
    }

    // ---------------------------------------------------------
    // LAYER 4: Stage 4 — Rainbow Halo, Fireworks, Snow & "MERRY CHRISTMAS!"
    // ---------------------------------------------------------
    if (this.p4 > 0.005) {
      const e4 = smoothstep(0, 1, this.p4);

      for (let i = 0; i < this.haloDots.length; i++) {
        const d = this.haloDots[i];
        const ang = d.angle + t * d.speed;
        const r = d.radius * (0.45 + 0.55 * e4);
        let ly = d.y;
        if (d.layer === 4) {
          ly = (d.y + t * 28) % 370;
        } else {
          ly = d.y + Math.sin(ang * 2 + t * 1.8) * 14;
        }
        const wx = Math.cos(ang) * r + ox;
        const wz = Math.sin(ang) * r;
        const twinkle = 0.62 + 0.38 * Math.sin(t * 4.5 + d.phase);
        pushDot(wx, ly, wz, d.size * 1.15, e4 * twinkle * 0.9, d.colorIdx);
      }

      for (let i = 0; i < this.snowDots.length; i++) {
        const d = this.snowDots[i];
        const sy = ((d.y - t * d.fallSpeed) % 440 + 440) % 440;
        const sx = d.x + Math.sin(t * d.swayFreq + d.phase) * d.swayAmp;
        const sz = d.z + Math.cos(t * d.swayFreq * 0.8 + d.phase) * (d.swayAmp * 0.6);
        const edgeFade = smoothstep(0, 28, sy) * (1 - smoothstep(410, 440, sy));
        pushDot(sx, sy, sz, d.size, e4 * edgeFade * 0.84, d.colorIdx);
      }

      for (let f = 0; f < this.fireworks.length; f++) {
        const fw = this.fireworks[f];
        const normAge = fw.age / fw.duration;
        const expand = 1 - Math.pow(1 - clamp(normAge * 1.6, 0, 1), 2.4);
        const fade = smoothstep(0, 0.08, normAge) * (1 - smoothstep(0.45, 1.0, normAge));
        if (fade <= 0.01) continue;

        const gravityDroop = 28 * normAge * normAge;
        for (let k = 0; k < fw.sparks.length; k++) {
          const sp = fw.sparks[k];
          const sx = fw.cx + sp.vx * expand;
          const sy = fw.cy + sp.vy * expand - gravityDroop;
          const sz = fw.cz + sp.vz * expand;
          const flicker = 0.72 + 0.28 * Math.sin(t * 16 + k * 0.7);
          pushDot(
            sx,
            sy,
            sz,
            sp.size * (0.7 + 0.5 * (1 - normAge)),
            e4 * fade * flicker,
            sp.useSecondary ? fw.secondaryColor : fw.primaryColor
          );
        }
      }

      const textPop = smoothstep(0.18, 0.92, this.p4);
      if (textPop > 0.01) {
        const yaw = Math.sin(t * 0.9) * 0.14;
        const cyaw = Math.cos(yaw);
        const syaw = Math.sin(yaw);
        const pivotX = 100;
        const floatY = Math.sin(t * 1.9) * 5;
        const textPalette = [14, 13, 16, 4, 24, 15];

        for (let i = 0; i < this.textDots.length; i++) {
          const d = this.textDots[i];
          const lx = (d.x - pivotX) * (0.7 + 0.3 * textPop);
          const lz = d.z;
          const rx = pivotX + lx * cyaw - lz * syaw;
          const rz = lx * syaw + lz * cyaw;
          const ry = d.y + floatY + Math.sin(t * 3.1 + d.phase) * 1.1;

          const wave = Math.sin(t * 3.6 - d.phase);
          const colorIdx =
            d.lineIndex === 0
              ? wave > 0.35
                ? 16
                : 14
              : textPalette[Math.floor((d.charIndex + t * 1.4) % textPalette.length)];

          pushDot(rx, ry, rz, 2.75, textPop * (0.85 + 0.15 * wave), colorIdx);
        }
      }
    }

    // ---------------------------------------------------------
    // Z-SORTED BACK-TO-FRONT LED BLOOM RENDER PASS
    // ---------------------------------------------------------
    ctx.globalCompositeOperation = 'lighter';
    for (let b = 0; b < Z_BUCKETS; b++) {
      let idx = this.bucketHead[b];
      while (idx !== -1) {
        const sprite = this.sprites[this.projC[idx]];
        const r = this.projR[idx];
        ctx.globalAlpha = this.projA[idx];
        ctx.drawImage(sprite, this.projX[idx] - r, this.projY[idx] - r, r * 2, r * 2);
        idx = this.dotNext[idx];
      }
    }

    // Soft radiant crown halo flare over the 3D apex star
    if (starGlowScreen) {
      const flareR = (58 + this.p4 * 18) * starGlowScreen.scale;
      const starHalo = ctx.createRadialGradient(
        starGlowScreen.sx,
        starGlowScreen.sy,
        0,
        starGlowScreen.sx,
        starGlowScreen.sy,
        flareR
      );
      starHalo.addColorStop(0, `rgba(255, 253, 235, ${0.42 * starGlowScreen.alpha})`);
      starHalo.addColorStop(0.28, `rgba(254, 240, 138, ${0.24 * starGlowScreen.alpha})`);
      starHalo.addColorStop(0.65, `rgba(251, 191, 36, ${0.08 * starGlowScreen.alpha})`);
      starHalo.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = starHalo;
      ctx.beginPath();
      ctx.arc(starGlowScreen.sx, starGlowScreen.sy, flareR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }
}
