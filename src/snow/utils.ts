// src/snow/utils.ts
import type { SnowfallOptions } from './types'
import type { QualityTier } from './constants'

/** 线性插值。 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** 数值限制在 [min, max]。 */
export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

/** 中位数（复制后排序，取中间值）。空数组返回 0。 */
export function median(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1] || 0
}

/** 判断 el 或其任意祖先是否匹配 selector。selector 非法时返回 false。 */
export function matchesUp(el: Element | null, selector: string): boolean {
  if (!el || !selector) return false
  try {
    return !!el.closest(selector)
  } catch {
    return false
  }
}

/** 创建 aria-hidden 的 canvas，带指定 CSS。 */
export function createCanvas(styles: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = styles
  return canvas
}

/** 读取视口/容器边界（坐标系统以容器左上角为原点）。 */
export interface ViewportBounds {
  left: number
  top: number
  width: number
  height: number
}

export function getBounds(container: HTMLElement, fixed: boolean): ViewportBounds {
  if (fixed) {
    return {
      left: 0,
      top: 0,
      width: document.documentElement.clientWidth,
      height: window.innerHeight,
    }
  }
  return container.getBoundingClientRect()
}

export function getWidth(container: HTMLElement, fixed: boolean): number {
  return Math.max(1, fixed ? document.documentElement.clientWidth : container.clientWidth)
}

export function getHeight(container: HTMLElement, fixed: boolean): number {
  return Math.max(1, fixed ? window.innerHeight : container.clientHeight)
}

/** 取当前 DPR，上限 2（堆积层固定用）。 */
export function getAccumDpr(): number {
  return Math.min(window.devicePixelRatio || 1, 2)
}

/** 堆积层 canvas 宽度（低分辨率放大绘制）。 */
export function accumCanvasWidth(cssWidth: number, accumulate: boolean): number {
  return accumulate ? Math.round(cssWidth * getAccumDpr()) : 1
}

/** 给定 options，计算当前帧的粒子总数。 */
export function computeFlakeCount(
  options: Required<SnowfallOptions>,
  viewportWidth: number,
  viewportHeight: number,
  tier: QualityTier,
): number {
  const area = viewportWidth * viewportHeight
  return Math.min(options.maxFlakes, Math.round(((options.density * area) / 1e4) * tier.share))
}

/** 取当前档位。autoQuality 关闭时返回"无限档"。 */
export function getTier(
  tierIndex: number,
  autoQuality: boolean,
  tiers: QualityTier[],
): QualityTier {
  if (!autoQuality) return { share: 1, dpr: 99, fps: 999 }
  return tiers[Math.min(tierIndex, tiers.length - 1)]
}

/** 取当前帧率上限。 */
export function getTargetFps(
  fpsCap: number,
  autoQuality: boolean,
  tierIndex: number,
  tiers: QualityTier[],
): number {
  return Math.min(fpsCap, getTier(tierIndex, autoQuality, tiers).fps)
}

/** 取当前档位的 DPR 上限。 */
export function getTargetDpr(options: Required<SnowfallOptions>, tier: QualityTier): number {
  return Math.min(window.devicePixelRatio || 1, options.dprCap, tier.dpr)
}
