import type { Stage } from '../types/tree';

export interface CodeToken {
  text: string;
  tone: 'keyword' | 'fn' | 'param' | 'op' | 'num' | 'str' | 'ident' | 'comment';
}

export interface StageConfig {
  stage: Stage;
  shortLabel: string;
  title: string;
  nextGesturePrompt: string;
  holdDurationMs: number;
  codeLines: CodeToken[][];
}

export const STAGE_CONFIGS: Record<Stage, StageConfig> = {
  0: {
    stage: 0,
    shortLabel: 'Idle',
    title: 'Standby Grid',
    nextGesturePrompt: 'Hold closed fist to build base',
    holdDurationMs: 700,
    codeLines: [
      [
        { text: 'def ', tone: 'keyword' },
        { text: 'standby_grid', tone: 'fn' },
        { text: '(', tone: 'op' },
        { text: 't', tone: 'param' },
        { text: '):', tone: 'op' },
      ],
      [
        { text: '  floor = ', tone: 'ident' },
        { text: 'dot_plane', tone: 'fn' },
        { text: '(', tone: 'op' },
        { text: '480', tone: 'num' },
        { text: ', ', tone: 'op' },
        { text: 't', tone: 'param' },
        { text: ')', tone: 'op' },
      ],
      [
        { text: '  return ', tone: 'keyword' },
        { text: 'await_gesture', tone: 'fn' },
        { text: '(', tone: 'op' },
        { text: '"fist"', tone: 'str' },
        { text: ')', tone: 'op' },
      ],
    ],
  },
  1: {
    stage: 1,
    shortLabel: 'Base',
    title: 'Initialize Base',
    nextGesturePrompt: 'Raise open palm to grow tiers',
    holdDurationMs: 700,
    codeLines: [
      [
        { text: 'def ', tone: 'keyword' },
        { text: 'init_base', tone: 'fn' },
        { text: '(', tone: 'op' },
        { text: 't', tone: 'param' },
        { text: '):', tone: 'op' },
      ],
      [
        { text: '  ring = ', tone: 'ident' },
        { text: 'orbit_ring', tone: 'fn' },
        { text: '(', tone: 'op' },
        { text: 'r=126', tone: 'num' },
        { text: ', ', tone: 'op' },
        { text: 'w=t', tone: 'param' },
        { text: ')', tone: 'op' },
      ],
      [
        { text: '  return ', tone: 'keyword' },
        { text: 'glow', tone: 'fn' },
        { text: '(ring, ', tone: 'op' },
        { text: '"#ff3b9a"', tone: 'str' },
        { text: ', ', tone: 'op' },
        { text: '"#00f0ff"', tone: 'str' },
        { text: ')', tone: 'op' },
      ],
    ],
  },
  2: {
    stage: 2,
    shortLabel: 'Tiers',
    title: 'Grow Pine Tiers',
    nextGesturePrompt: 'Pinch thumb & index to decorate',
    holdDurationMs: 700,
    codeLines: [
      [
        { text: 'def ', tone: 'keyword' },
        { text: 'grow_tiers', tone: 'fn' },
        { text: '(', tone: 'op' },
        { text: 't', tone: 'param' },
        { text: '):', tone: 'op' },
      ],
      [
        { text: '  pine = ', tone: 'ident' },
        { text: 'cone_layers', tone: 'fn' },
        { text: '(', tone: 'op' },
        { text: '8', tone: 'num' },
        { text: ', ', tone: 'op' },
        { text: 'lift=hand_y', tone: 'param' },
        { text: ')', tone: 'op' },
      ],
      [
        { text: '  return ', tone: 'keyword' },
        { text: 'bloom', tone: 'fn' },
        { text: '(pine, ', tone: 'op' },
        { text: '"emerald"', tone: 'str' },
        { text: ')', tone: 'op' },
      ],
    ],
  },
  3: {
    stage: 3,
    shortLabel: 'Decor',
    title: 'Decorate Tree',
    nextGesturePrompt: 'Spread both open palms wide to celebrate',
    holdDurationMs: 700,
    codeLines: [
      [
        { text: 'def ', tone: 'keyword' },
        { text: 'add_decorations', tone: 'fn' },
        { text: '():', tone: 'op' },
      ],
      [
        { text: '  ribbon = ', tone: 'ident' },
        { text: 'helix_gold', tone: 'fn' },
        { text: '(', tone: 'op' },
        { text: 'turns=5.5', tone: 'num' },
        { text: ')', tone: 'op' },
      ],
      [
        { text: '  return ', tone: 'keyword' },
        { text: 'baubles + ribbon + ', tone: 'ident' },
        { text: 'star_3d', tone: 'fn' },
        { text: '()', tone: 'op' },
      ],
    ],
  },
  4: {
    stage: 4,
    shortLabel: 'Bloom',
    title: 'Full Bloom & Celebrate',
    nextGesturePrompt: 'Hold both fists low to reset',
    holdDurationMs: 1500,
    codeLines: [
      [
        { text: 'def ', tone: 'keyword' },
        { text: 'celebrate_loop', tone: 'fn' },
        { text: '():', tone: 'op' },
      ],
      [
        { text: '  sky = ', tone: 'ident' },
        { text: 'fireworks', tone: 'fn' },
        { text: '() + ', tone: 'op' },
        { text: 'snow_3d', tone: 'fn' },
        { text: '()', tone: 'op' },
      ],
      [
        { text: '  emit(', tone: 'fn' },
        { text: '"MERRY CHRISTMAS!"', tone: 'str' },
        { text: ', halo=', tone: 'ident' },
        { text: 'True', tone: 'keyword' },
        { text: ')', tone: 'op' },
      ],
    ],
  },
};
