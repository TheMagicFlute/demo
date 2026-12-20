// src/snow/surface-baking.ts
// 把一个 DOM 元素渲染到 offscreen canvas，扫描 alpha 提取"表面点"（雪能落下的顶部边缘），
// 建立邻接链，计算每个点的容量 cap 和当前高度 h。
// 纯函数；不维护状态。

import type { SnowfallOptions } from './types'
import { ImageCache, type SvgWaitingSurface } from './image-cache'

export interface BakedSurface {
  n: number
  lx: Float32Array
  ly: Float32Array
  cap: Float32Array
  h: Float32Array
  hd: Float32Array
  nbL: Int32Array
  nbR: Int32Array
  byCol: number[][]
  radius: number
}

export interface BakeInput {
  el: Element
  rect: DOMRect
  fillFraction: number
  options: Required<SnowfallOptions>
  imageCache: ImageCache
  isText: boolean
  isSvg: boolean
  blockers: Element[]
  waitingHandle: SvgWaitingSurface
}

/** 表面底部额外留出的像素，给雪留生长空间。 */
const BOTTOM_PADDING = 12
/** 每列"表面点"上方必须连续透明的像素数。 */
const CLEAR_ABOVE = 10

export function bakeSurface(input: BakeInput): BakedSurface | null {
  const { el, rect, fillFraction, options, imageCache, isText, isSvg, blockers, waitingHandle } =
    input

  const w = Math.ceil(rect.width)
  const h = Math.ceil(rect.height) + BOTTOM_PADDING
  if (w < 8 || rect.height < 4 || w * h > 4e6) return null

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.translate(-rect.left, -rect.top + BOTTOM_PADDING)

  // 圆角检测（text/svg 不走）
  const cornerRadii = isText || isSvg ? null : detectRadius(el, rect)
  const cornerRadius = cornerRadii ? Math.max(cornerRadii[0], cornerRadii[1]) : 0

  if (cornerRadii) {
    ctx.save()
    ctx.beginPath()
    traceRoundedRect(ctx, rect, cornerRadii)
    ctx.clip()
  }

  // 按类型绘制内容
  if (isText) {
    paintText(ctx, el as HTMLElement, options.textMinSize)
  } else if (isSvg) {
    paintSvg(ctx, el, imageCache, waitingHandle)
  } else if (el.tagName === 'IMG' && imageCache.isReadable(el as HTMLImageElement)) {
    imageCache.drawWithObjectFit(ctx, el as HTMLImageElement, rect)
  } else {
    ctx.fillRect(rect.left, rect.top, rect.width, rect.height)
  }
  if (cornerRadii) ctx.restore()

  // 绘制 blockers（遮挡元素不可积雪）
  for (const blocker of blockers) {
    const bRect = blocker.getBoundingClientRect()
    if (
      !bRect.width ||
      bRect.right < rect.left ||
      bRect.left > rect.right ||
      bRect.bottom < rect.top - BOTTOM_PADDING ||
      bRect.top > rect.top - BOTTOM_PADDING + h
    ) {
      continue
    }
    const blockerImg = blocker.tagName === 'IMG' ? blocker : blocker.querySelector('img')
    if (blockerImg instanceof HTMLImageElement && imageCache.isReadable(blockerImg)) {
      imageCache.drawWithObjectFit(ctx, blockerImg, blockerImg.getBoundingClientRect())
    } else {
      ctx.fillRect(bRect.left, bRect.top, bRect.width, bRect.height)
    }
  }

  // 扫描 ImageData
  const pixels = ctx.getImageData(0, 0, w, h).data
  const isSolid = (x: number, y: number): boolean => y >= 0 && pixels[(y * w + x) * 4 + 3] > 127

  // 每列找"表面点"：从上往下第一个实心且上方 CLEAR_ABOVE 像素连续透明的点
  const colToPointIdx: number[][] = []
  const pointX: number[] = []
  const pointY: number[] = []
  for (let x = 0; x < w; x++) {
    const colPoints: number[] = []
    colToPointIdx.push(colPoints)
    for (let y = 1; y < h; y++) {
      if (!isSolid(x, y) || isSolid(x, y - 1)) continue
      let clearAbove = true
      for (let k = 2; k <= CLEAR_ABOVE; k++) {
        if (isSolid(x, y - k)) {
          clearAbove = false
          break
        }
      }
      if (!clearAbove) continue
      colPoints.push(pointX.length)
      pointX.push(x)
      pointY.push(y - BOTTOM_PADDING)
    }
  }

  const n = pointX.length
  const lx = new Float32Array(n)
  const ly = new Float32Array(n)
  const cap = new Float32Array(n)
  const hArr = new Float32Array(n)
  const hd = new Float32Array(n)
  const nbL = new Int32Array(n).fill(-1)
  const nbR = new Int32Array(n).fill(-1)

  for (let i = 0; i < n; i++) {
    lx[i] = pointX[i] + 0.5
    ly[i] = pointY[i]
  }

  // 邻接链：相邻列的点按 y 最接近配对
  for (let x = 0; x + 1 < w; x++) {
    for (const i of colToPointIdx[x]) {
      let best = -1
      let bestDist = 3
      for (const j of colToPointIdx[x + 1]) {
        const d = Math.abs(pointY[j] - pointY[i])
        if (d < bestDist && nbR[j] === -1) {
          bestDist = d
          best = j
        }
      }
      if (best >= 0) {
        nbR[i] = best
        nbL[best] = i
      }
    }
  }

  // 从每条链的起点遍历，按链长决定容量
  for (let i = 0; i < n; i++) {
    if (nbL[i] !== -1) continue
    const chain: number[] = []
    for (let j = i; j !== -1; j = nbR[j]) chain.push(j)
    const chainLen = chain.length
    const seed = 100 * Math.random()
    chain.forEach((j, k) => {
      // 两端渐变衰减
      const fade = Math.sqrt(
        Math.min(
          1,
          Math.min(k + 0.5, chainLen - k - 0.5) / Math.min(12, Math.max(5, cornerRadius)),
        ),
      )
      const leftIdx = nbL[j] >= 0 ? nbL[j] : j
      const rightIdx = nbR[j] >= 0 ? nbR[j] : j
      const slope =
        Math.abs(pointY[rightIdx] - pointY[leftIdx]) /
        Math.max(1, (leftIdx !== j ? 1 : 0) + (rightIdx !== j ? 1 : 0))
      const slopeFactor = isSvg
        ? slope < 0.6
          ? 1
          : Math.max(0, (1.6 - slope) / 1)
        : slope < 0.35
          ? 1
          : Math.max(0, (0.75 - slope) / 0.4)
      const variation =
        0.85 + 0.3 * (0.5 + 0.5 * Math.sin(k / 17 + seed) * Math.sin(k / 7.3 + 2 * seed))
      cap[j] = Math.min(options.maxDepth, 0.3 * chainLen) * fade * slopeFactor * variation
    })
  }

  for (let i = 0; i < n; i++) hArr[i] = cap[i] * fillFraction

  return { n, lx, ly, cap, h: hArr, hd, nbL, nbR, byCol: colToPointIdx, radius: cornerRadius }
}

function detectRadius(el: Element, rect: DOMRect): number[] | null {
  let node: Element | null = el
  for (
    let depth = 0;
    node && node !== document.body && depth < 5;
    depth++, node = node.parentElement
  ) {
    const r = depth === 0 ? rect : node.getBoundingClientRect()
    if (
      depth > 0 &&
      (Math.abs(r.top - rect.top) > 1.5 || r.left > rect.left + 1.5 || r.right < rect.right - 1.5)
    ) {
      break
    }
    const style = getComputedStyle(node)
    const radii = [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ].map((v) => (v.includes('%') ? (parseFloat(v) / 100) * r.width : parseFloat(v)) || 0)
    const scale = Math.min(
      1,
      r.width / Math.max(1, radii[0] + radii[1], radii[2] + radii[3]),
      r.height / Math.max(1, radii[0] + radii[3], radii[1] + radii[2]),
    )
    for (let i = 0; i < 4; i++) radii[i] *= scale
    if (radii[0] || radii[1]) {
      if (depth > 0) {
        if (rect.left > r.left + 1.5) {
          radii[0] = 0
          radii[3] = 0
        }
        if (rect.right < r.right - 1.5) {
          radii[1] = 0
          radii[2] = 0
        }
      }
      return radii
    }
  }
  return null
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  rect: { left: number; top: number; width: number; height: number },
  [tl, tr, br, bl]: number[],
): void {
  const x = rect.left
  const y = rect.top
  const x2 = x + rect.width
  const y2 = y + rect.height
  ctx.moveTo(x + tl, y)
  ctx.arcTo(x2, y, x2, y2, tr)
  ctx.arcTo(x2, y2, x, y2, br)
  ctx.arcTo(x, y2, x, y, bl)
  ctx.arcTo(x, y, x2, y, tl)
  ctx.closePath()
}

function paintText(ctx: CanvasRenderingContext2D, el: HTMLElement, minSize: number): void {
  const style = getComputedStyle(el)
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  if ('letterSpacing' in ctx) {
    ;(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing =
      style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
  }
  const range = document.createRange()
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parentEl = node.parentElement
    if (!parentEl) continue
    const parentStyle = getComputedStyle(parentEl)
    if (parseFloat(parentStyle.fontSize) < minSize) continue
    if (parentStyle.visibility === 'hidden') continue

    ctx.font = `${parentStyle.fontStyle} ${parentStyle.fontWeight} ${parentStyle.fontSize} ${parentStyle.fontFamily}`
    const text = node.textContent || ''
    for (const match of text.matchAll(/\S/g)) {
      const idx = match.index!
      range.setStart(node, idx)
      range.setEnd(node, idx + match[0].length)
      const charRect = range.getBoundingClientRect()
      if (!charRect.width) continue

      const metrics = ctx.measureText(match[0])
      const extended = metrics as TextMetrics & {
        fontBoundingBoxAscent?: number
        fontBoundingBoxDescent?: number
      }
      const ascent = extended.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent
      const descent = extended.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent
      ctx.fillText(
        match[0],
        charRect.left,
        charRect.top + (charRect.height - (ascent + descent)) / 2 + ascent,
      )
    }
  }
}

function paintSvg(
  ctx: CanvasRenderingContext2D,
  el: Element,
  imageCache: ImageCache,
  waitingHandle: SvgWaitingSurface,
): void {
  const svgEl = el.tagName.toLowerCase() === 'svg' ? (el as SVGSVGElement) : el.querySelector('svg')
  if (!svgEl) return
  const svgRect = svgEl.getBoundingClientRect()
  if (!svgRect.width || !svgRect.height) return
  const entry = imageCache.getSvgImage(svgEl, svgRect, waitingHandle)
  if (entry.ready) {
    if (entry.failed) {
      ctx.fillRect(svgRect.left, svgRect.top, svgRect.width, svgRect.height)
    } else {
      ctx.drawImage(entry.img, svgRect.left, svgRect.top, svgRect.width, svgRect.height)
    }
  }
}
