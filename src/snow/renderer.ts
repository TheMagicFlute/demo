// src/snow/renderer.ts
// 三张 canvas：背景光晕（低分辨率 + blur）、主层（全 DPR）、堆积层（半 DPR）。
// 负责尺寸管理、sprite 缓存、三类绘制。

import type { SnowfallOptions } from './types'
import {
  BOKEH_CANVAS_CSS,
  MAIN_CANVAS_CSS,
  ACCUM_CANVAS_CSS,
  PALETTES,
  FLAKE_LAYERS,
  FADE_BOTTOM_FRACTION,
  type FlakeLayerSpec,
  type QualityTier,
} from './constants'
import {
  createCanvas,
  getBounds,
  getWidth,
  getHeight,
  accumCanvasWidth,
  getTargetDpr,
  type ViewportBounds,
} from './utils'

/** 光晕团参数：[cx, cy, r]，坐标是 [0,1] 归一化。 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
interface BokehBlob {
  cx: number
  cy: number
  r: number
}

/** 单个 sprite 的缓存条目。 */
interface SpriteCache {
  canvas: HTMLCanvasElement
  /** 半径（CSS px），绘制时 drawImage 的尺寸基准。 */
  radius: number
}

export interface RendererHost {
  container: HTMLElement
  fixed: boolean
  /** 当前 options（可变引用，set() 后其他模块看到的是新值）。 */
  options: Required<SnowfallOptions>
}

export interface ResizeResult {
  changed: boolean
  prevWidth: number
  prevHeight: number
}

export class CanvasRenderer {
  public readonly bokehCanvas: HTMLCanvasElement
  public readonly mainCanvas: HTMLCanvasElement
  public readonly accumCanvas: HTMLCanvasElement
  public readonly bokehCtx: CanvasRenderingContext2D
  public readonly mainCtx: CanvasRenderingContext2D
  public readonly accumCtx: CanvasRenderingContext2D

  /** 当前主层 DPR 缩放。 */
  private dprScale = 1
  /** 当前视口宽（CSS px）。 */
  private viewportWidth = 1
  /** 当前视口高（CSS px）。 */
  private viewportHeight = 1
  /** 分层 sprite 缓存（按 FLAKE_LAYERS 顺序）。 */
  private sprites: SpriteCache[] = []

  constructor(private readonly host: RendererHost) {
    // 创建容器 div（不固定时不改容器，只 prepend）
    this.bokehCanvas = createCanvas(BOKEH_CANVAS_CSS)
    this.mainCanvas = createCanvas(MAIN_CANVAS_CSS)
    this.accumCanvas = createCanvas(ACCUM_CANVAS_CSS)
    this.bokehCtx = this.bokehCanvas.getContext('2d')!
    this.mainCtx = this.mainCanvas.getContext('2d')!
    this.accumCtx = this.accumCanvas.getContext('2d')!
  }

  /** 返回当前视口边界（用于表面坐标计算）。 */
  getBounds(): ViewportBounds {
    return getBounds(this.host.container, this.host.fixed)
  }

  getWidth(): number {
    return getWidth(this.host.container, this.host.fixed)
  }

  getHeight(): number {
    return getHeight(this.host.container, this.host.fixed)
  }

  getViewport(): { width: number; height: number } {
    return { width: this.viewportWidth, height: this.viewportHeight }
  }

  getDprScale(): number {
    return this.dprScale
  }

  /**
   * 同步尺寸。force=true 时强制重建（即使尺寸未变）。
   * changed=true 表示视口宽或高有变化（粒子位置需要按比例缩放）。
   * sprite 重建在尺寸或 DPR 变化时都会发生，与 changed 独立。
   */
  resize(force: boolean, tier: QualityTier): ResizeResult {
    const w = this.getWidth()
    const h = this.getHeight()
    const dpr = getTargetDpr(this.host.options, tier)
    const accumW = accumCanvasWidth(w, this.host.options.accumulate)
    const prevW = this.viewportWidth
    const prevH = this.viewportHeight

    if (
      !force &&
      w === prevW &&
      h === prevH &&
      dpr === this.dprScale &&
      this.accumCanvas.width === accumW
    ) {
      return { changed: false, prevWidth: prevW, prevHeight: prevH }
    }

    this.viewportWidth = w
    this.viewportHeight = h
    this.dprScale = dpr

    this.mainCanvas.width = Math.round(w * dpr)
    this.mainCanvas.height = Math.round(h * dpr)
    this.accumCanvas.width = accumW
    this.accumCanvas.height = accumCanvasWidth(h, this.host.options.accumulate)
    this.bokehCanvas.width = Math.max(32, Math.round(0.1 * w))
    this.bokehCanvas.height = Math.max(24, Math.round(0.1 * h))

    this.buildSprites()

    return { changed: prevW !== w || prevH !== h, prevWidth: prevW, prevHeight: prevH }
  }

  /** 重建分层 sprite（渐变圆）。 */
  private buildSprites(): void {
    const { options } = this.host
    const dpr = this.dprScale
    this.sprites = FLAKE_LAYERS.map((layer: FlakeLayerSpec) => {
      const maxR = layer.radius[1] * options.size * dpr
      const size = Math.ceil(2 * maxR) + 2
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')!
      const center = size / 2
      const gradient = ctx.createRadialGradient(center, center, 0, center, center, maxR)
      gradient.addColorStop(0, `rgba(${options.flakeRgb},${layer.alpha})`)
      gradient.addColorStop(
        Math.max(0, 1 - layer.softness),
        `rgba(${options.flakeRgb},${layer.alpha})`,
      )
      gradient.addColorStop(1, `rgba(${options.flakeRgb},0)`)
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, size, size)
      return { canvas, radius: maxR / dpr }
    })
  }

  /** 绘制背景光晕。t 是累计经过时间（秒）。 */
  drawBokeh(t: number): void {
    const w = this.bokehCanvas.width
    const h = this.bokehCanvas.height
    const palette = PALETTES[this.host.options.palette]
    const ctx = this.bokehCtx
    ctx.clearRect(0, 0, w, h)
    if (!palette) return
    if (!this.host.fixed) {
      ctx.fillStyle = '#05070d'
      ctx.fillRect(0, 0, w, h)
    }
    // 3 个缓慢漂移的径向渐变团
    const blobs: [number, number, number][] = [
      [0.22 + 0.06 * Math.sin(0.08 * t), 0.18 + 0.05 * Math.cos(0.07 * t), 0.55],
      [0.8 + 0.05 * Math.cos(0.06 * t), 0.62 + 0.06 * Math.sin(0.09 * t), 0.45],
      [0.78 + 0.05 * Math.sin(0.07 * t + 2), 0.15 + 0.04 * Math.cos(0.05 * t), 0.4],
    ]
    ctx.globalCompositeOperation = 'lighter'
    blobs.forEach(([bx, by, br], i) => {
      const cx = bx * w
      const cy = by * h
      const r = br * Math.max(w, h)
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
      grad.addColorStop(0, palette[i])
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)
    })
    ctx.globalCompositeOperation = 'source-over'
    if (this.host.fixed) return
    // 非 fixed：底部加一层黑色渐变（把光晕融进页面底部）
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0.55, 'rgba(5,7,13,0)')
    grad.addColorStop(1, 'rgba(5,7,13,1)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }

  /**
   * 绘制主层雪粒。
   * @param count 主粒子数
   * @param extraCount 吹起的额外粒子数（位于 maxFlakes..maxFlakes+extraCount）
   * @param layers 每个粒子的分层索引
   * @param posX 粒子 x 位置
   * @param posY 粒子 y 位置
   * @param radius 粒子半径
   * @param maxFlakes 主粒子槽位上限
   */
  drawMainLayer(
    count: number,
    extraCount: number,
    layers: Uint8Array,
    posX: Float32Array,
    posY: Float32Array,
    radius: Float32Array,
    maxFlakes: number,
  ): void {
    const ctx = this.mainCtx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.mainCanvas.width, this.mainCanvas.height)
    ctx.setTransform(this.dprScale, 0, 0, this.dprScale, 0, 0)

    const fadeFrac = this.host.options.fadeBottom ?? (this.host.fixed ? 0 : FADE_BOTTOM_FRACTION)
    const fadeHeight = Math.max(1, this.viewportHeight * fadeFrac)
    const fadeStart = fadeFrac > 0 ? this.viewportHeight - fadeHeight : Infinity

    for (let layerIdx = 0; layerIdx < FLAKE_LAYERS.length; layerIdx++) {
      const sprite = this.sprites[layerIdx]
      if (!sprite) continue
      const drawRange = (start: number, end: number): void => {
        for (let i = start; i < end; i++) {
          if (layers[i] !== layerIdx) continue
          const y = posY[i]
          let alpha = 1
          if (y > fadeStart) {
            alpha = 1 - (y - fadeStart) / fadeHeight
            if (alpha <= 0) continue
          }
          ctx.globalAlpha = alpha
          const r = radius[i]
          ctx.drawImage(sprite.canvas, posX[i] - r, y - r, 2 * r, 2 * r)
        }
      }
      drawRange(0, count)
      drawRange(maxFlakes, maxFlakes + extraCount)
    }
    ctx.globalAlpha = 1
  }
}
