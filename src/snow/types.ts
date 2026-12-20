// src/snow/types.ts
// 公共 API 类型。引擎内部实现细节不对外暴露。

export type SnowfallPalette = 'winter' | 'leetcode' | 'ai' | 'off'

export interface SnowfallOptions {
  /** 粒子密度：每 10000px² 多少粒子。默认 16。 */
  density?: number
  /** 粒子总数上限。默认 2000。 */
  maxFlakes?: number
  /** 下落速度倍率。默认 1。 */
  speed?: number
  /** 基础风力（px/s）。默认 18。 */
  wind?: number
  /** 尺寸倍率。默认 1。 */
  size?: number
  /** 是否启用 bokeh 层（大而虚的近景粒子）。默认 true。 */
  bokeh?: boolean
  /** 是否启用积雪。默认 true。 */
  accumulate?: boolean
  /** 积雪速率。默认 1。 */
  accumRate?: number
  /** 最大积雪厚度（px）。默认 7。 */
  maxDepth?: number
  /** 落雪粘附概率 0–1。默认 0.5。 */
  stick?: number
  /** 是否启用鼠标交互（风场 + 吹雪）。默认 true。 */
  interactive?: boolean
  /** 背景光晕调色板，off 关闭。默认 "winter"。 */
  palette?: SnowfallPalette
  /** 帧率上限。默认 60。 */
  fpsCap?: number
  /** DPR 上限。默认 2。 */
  dprCap?: number
  /** 自动降级（帧率不达标时降低档位）。默认 true。 */
  autoQuality?: boolean
  /** 强制 reduced-motion（静态帧）。默认 false。 */
  forceReducedMotion?: boolean
  /** 挂到 fixed 层（相对视口），否则随容器滚动。默认 false。 */
  fixed?: boolean
  /** fixed 模式的 z-index。默认 9990。 */
  zIndex?: number
  /** 整体透明度 0–1。默认 1。 */
  opacity?: number
  /** 底部淡出比例 0–1，null 则自动（fixed 时不淡出）。默认 null。 */
  fadeBottom?: number | null
  /** 积雪表面的 CSS 选择器。默认 "[data-snow-surface]"。 */
  surfaces?: string
  /** 文本表面（逐字烘焙）的选择器。默认 '[data-snow-surface="text"]'。 */
  textSurfaces?: string
  /** 遮挡元素（不会积雪）的选择器。默认 "[data-snow-block]"。 */
  blockers?: string
  /** 排除区域（整块不参与）的选择器。默认 "[data-snow-off]"。 */
  exclude?: string
  /** 雪花 RGB 通道，如 "238,244,255"。默认近白。 */
  flakeRgb?: string
  /** 文本表面最小字号（px），小于此不烘焙。默认 20。 */
  textMinSize?: number
}

export interface SnowfallStats {
  /** 当前状态：running / paused / static / off 等。 */
  state: string
  /** 最近统计窗口的 FPS。 */
  fps: number
  /** 平均每帧工作时长（ms）。 */
  workMs: number
  /** 当前粒子数（含被吹起的额外粒子）。 */
  flakes: number
  /** 当前降级档位 0/1/2。 */
  tier: number
  /** 累计落地次数。 */
  landed: number
}

export interface SnowfallInstance {
  /** 实时统计对象（引擎原地更新，可直接读取）。 */
  readonly stats: SnowfallStats
  /** 热更新选项。palette/bokeh/size/autoQuality/maxDepth/surfaces 等变化会触发重建。 */
  set(options: Partial<SnowfallOptions>): void
  /** 快进模拟 N 秒（调试用）。 */
  simulate(seconds?: number): void
  /** 重置粒子并重新播放。 */
  replay(): void
  /** 开启/关闭（关闭时停 rAF 并隐藏 canvas）。 */
  setEnabled(enabled: boolean): void
  /** 当前是否启用。 */
  readonly enabled: boolean
  /** 重新扫描 DOM 并重建积雪表面。 */
  rebuildSurfaces(): void
  /** 当前选项快照。 */
  readonly options: SnowfallOptions
  /** 清空所有积雪。 */
  clearSnow(): void
  /** 把积雪填满到上限。 */
  fillSnow(): void
  /** 彻底销毁（移除 canvas、rAF、事件监听）。 */
  destroy(): void
}
