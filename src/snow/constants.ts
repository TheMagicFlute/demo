// src/snow/constants.ts
import type { SnowfallOptions, SnowfallPalette } from './types'

/** 全部选项的完整默认值（Required 保证不遗漏）。 */
export const DEFAULT_OPTIONS: Required<SnowfallOptions> = {
  density: 16,
  maxFlakes: 2000,
  speed: 1,
  wind: 18,
  size: 1,
  bokeh: true,
  accumulate: true,
  accumRate: 1,
  maxDepth: 7,
  stick: 0.5,
  interactive: true,
  palette: 'winter',
  fpsCap: 60,
  dprCap: 2,
  autoQuality: true,
  forceReducedMotion: false,
  fixed: false,
  zIndex: 9990,
  opacity: 1,
  fadeBottom: null,
  surfaces: '[data-snow-surface]',
  textSurfaces: '[data-snow-surface="text"]',
  blockers: '[data-snow-block]',
  exclude: '[data-snow-off]',
  flakeRgb: '238,244,255',
  textMinSize: 20,
}

/** 粒子分层定义。按黄金比例散列分配，四层共享和 = 1。 */
export interface FlakeLayerSpec {
  name: 'bokeh' | 'far' | 'mid' | 'near'
  share: number
  radius: [min: number, max: number]
  softness: number
  alpha: number
  speed: [min: number, max: number]
  sway: number
  wind: number
  lands: boolean
}

export const FLAKE_LAYERS: FlakeLayerSpec[] = [
  {
    name: 'bokeh',
    share: 0.05,
    radius: [8, 14],
    softness: 1,
    alpha: 0.08,
    speed: [12, 20],
    sway: 10,
    wind: 0.3,
    lands: false,
  },
  {
    name: 'far',
    share: 0.5,
    radius: [0.6, 1],
    softness: 0.5,
    alpha: 0.45,
    speed: [20, 30],
    sway: 5,
    wind: 0.5,
    lands: false,
  },
  {
    name: 'mid',
    share: 0.32,
    radius: [1.1, 1.7],
    softness: 0.4,
    alpha: 0.62,
    speed: [36, 50],
    sway: 7,
    wind: 0.75,
    lands: true,
  },
  {
    name: 'near',
    share: 0.13,
    radius: [2.1, 3],
    softness: 0.45,
    alpha: 0.55,
    speed: [52, 72],
    sway: 9,
    wind: 1,
    lands: true,
  },
]

/** 背景光晕调色板。每项是 3 个 rgba 颜色，对应 3 个径向渐变团。 */
export const PALETTES: Partial<Record<SnowfallPalette, [string, string, string]>> = {
  winter: ['rgba(60,100,200,0.55)', 'rgba(80,160,230,0.40)', 'rgba(140,110,240,0.35)'],
  leetcode: ['rgba(255,161,22,0.45)', 'rgba(255,107,61,0.30)', 'rgba(255,209,102,0.25)'],
  ai: ['rgba(175,82,222,0.50)', 'rgba(63,107,243,0.45)', 'rgba(120,92,255,0.30)'],
}

/** 自动降级档位：share=粒子比例，dpr=渲染倍率，fps=帧率上限。 */
export interface QualityTier {
  share: number
  dpr: number
  fps: number
}

export const QUALITY_TIERS: QualityTier[] = [
  { share: 1, dpr: 2, fps: 60 },
  { share: 0.6, dpr: 1.5, fps: 30 },
  { share: 0.45, dpr: 1, fps: 24 },
]

/** 鼠标吹雪产生的额外粒子槽位上限。 */
export const EXTRA_PARTICLE_CAPACITY = 400

/** 非 fixed 模式下底部淡出比例。 */
export const FADE_BOTTOM_FRACTION = 0.35

/** 风场网格尺寸。 */
export const GRID_COLS = 32
export const GRID_ROWS = 18
export const GRID_CELL_COUNT = GRID_COLS * GRID_ROWS

/** 主层 canvas 与堆积层 canvas 的 z-index。 */
export const ACCUM_CANVAS_Z_INDEX = 2

/** 主层/堆积层 canvas 基础 CSS。 */
export const CANVAS_BASE_CSS =
  'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;'

/** 背景光晕 canvas CSS（额外加 blur + scale）。 */
export const BOKEH_CANVAS_CSS = CANVAS_BASE_CSS + 'filter:blur(14px);transform:scale(1.08);'

/** 主层 canvas CSS */
export const MAIN_CANVAS_CSS = CANVAS_BASE_CSS

/** 堆积层 canvas CSS（额外加 z-index，fixed 时改 position:fixed）。 */
export const ACCUM_CANVAS_CSS = CANVAS_BASE_CSS + `z-index:${ACCUM_CANVAS_Z_INDEX};`
