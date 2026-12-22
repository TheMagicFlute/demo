// src/snow/surface-manager.ts
// 表面发现 / 烘焙调度 / 落雪 / 积雪松弛 / 鼠标吹雪 / 绘制。
// 通过 host 回调读取 options、视口、reduced-motion 状态。

import type { SnowfallOptions } from './types'
import { ImageCache, type SvgWaitingSurface } from './image-cache'
import { bakeSurface } from './surface-baking'
import { matchesUp, getAccumDpr } from './utils'

export interface BrushedVolume {
  x: number
  y: number
  vol: number
}

export interface SurfaceManagerHost {
  container: HTMLElement
  getOptions: () => Required<SnowfallOptions>
  getFixed: () => boolean
  getViewport: () => { width: number; height: number; left: number; top: number }
  isReducedMotion: () => boolean
}

interface Surface extends SvgWaitingSurface {
  el: Element
  text: boolean
  svg: boolean
  w: number
  ht: number
  x: number
  y: number
  clippers: Element[]
  clip: { l: number; t: number; r: number; b: number }
  visible: boolean
  built: boolean
  n: number
  lx?: Float32Array
  ly?: Float32Array
  cap?: Float32Array
  h?: Float32Array
  hd?: Float32Array
  nbL?: Int32Array
  nbR?: Int32Array
  byCol?: number[][]
  radius?: number
  shownAt?: number
  recheck?: boolean
  shown?: boolean
}

export class SurfaceManager {
  private surfaces: Surface[] = []
  private dirty = false
  private lastDrawTime = 0
  private lastSyncTime = -1e9
  private forceDraw = false
  private invalidateRequested = false
  private lastRecheckTime = -1e9
  private readonly visibilityObserver: IntersectionObserver | null = null
  private readonly elementVisibility = new WeakMap<Element, boolean>()
  private readonly initialFillFraction = new WeakMap<Element, number>()
  private readonly imageCache = new ImageCache()

  constructor(private readonly host: SurfaceManagerHost) {
    this.imageCache.attach((img) => this.handleImageLoaded(img))
    if (typeof IntersectionObserver === 'function') {
      this.visibilityObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            this.elementVisibility.set(entry.target, entry.isIntersecting)
          }
        },
        { rootMargin: '100% 0px' },
      )
    }
  }

  get count(): number {
    return this.surfaces.reduce((sum, s) => sum + s.n, 0)
  }

  private handleImageLoaded(img: HTMLImageElement): void {
    const options = this.host.getOptions()
    const isBlocker = matchesUp(img, options.blockers)
    for (const s of this.surfaces) {
      if (isBlocker || s.el === img) s.built = false
    }
  }

  private currentFillFraction(s: Surface): number {
    if (!s.n || !s.h || !s.cap) return this.initialFillFraction.get(s.el) ?? 0
    let hSum = 0
    let capSum = 0
    for (let i = 0; i < s.n; i++) {
      hSum += s.h[i]
      capSum += s.cap[i]
    }
    return capSum > 0 ? hSum / capSum : 0
  }

  private createSurface(el: Element, options: Required<SnowfallOptions>): Surface {
    let isText = false
    try {
      isText = el.matches(options.textSurfaces)
    } catch {
      isText = false
    }
    return {
      el,
      text: isText,
      svg: el.getAttribute('data-snow-surface') === 'svg',
      w: 0,
      ht: 0,
      x: 0,
      y: 0,
      clippers: this.detectClippers(el),
      clip: { l: -1e9, t: -1e9, r: 1e9, b: 1e9 },
      visible: false,
      built: false,
      n: 0,
    }
  }

  private detectClippers(el: Element): Element[] {
    const result: Element[] = []
    let { position } = getComputedStyle(el)
    for (
      let node = el.parentElement;
      node && node !== document.body && node !== document.documentElement;
      node = node.parentElement
    ) {
      const style = getComputedStyle(node)
      const isContaining =
        style.transform !== 'none' ||
        style.filter !== 'none' ||
        style.perspective !== 'none' ||
        /paint|layout/.test(style.contain)
      const hasPosition = isContaining || style.position !== 'static'
      const shouldCheck =
        position === 'fixed' ? isContaining : position !== 'absolute' || hasPosition
      if (
        shouldCheck &&
        (style.overflowX !== 'visible' ||
          style.overflowY !== 'visible' ||
          style.contain.includes('paint'))
      ) {
        result.push(node)
      }
      if (shouldCheck) {
        position =
          style.position === 'absolute' || style.position === 'fixed' ? style.position : 'static'
      }
    }
    return result
  }

  private isOpaqueOverlay(el: Element, ancestor: Element, x: number, y: number): boolean {
    for (const node of document.elementsFromPoint(x, y)) {
      if (ancestor.contains(node) || node.contains(el)) break
      if (node instanceof SVGElement || /^(IMG|CANVAS|VIDEO|IFRAME)$/.test(node.tagName)) {
        return true
      }
      const style = getComputedStyle(node)
      const bg = style.backgroundColor
      const opaqueBg = !(bg === 'transparent' || /, 0\)$/.test(bg))
      const hasBgImage = style.backgroundImage !== 'none'
      const hasBackdrop = !!style.backdropFilter && style.backdropFilter !== 'none'
      if (opaqueBg || hasBgImage || hasBackdrop) return true
    }
    return false
  }

  private isOccluded(el: Element, rect: DOMRect): boolean {
    if (!this.host.getFixed() || typeof document.elementFromPoint !== 'function') {
      return false
    }
    const probeY = rect.top + Math.min(3, rect.height / 2)
    if (probeY < 0 || probeY >= window.innerHeight) return false
    const ancestor = el.parentElement || el
    for (const frac of [0.05, 0.275, 0.5, 0.725, 0.95]) {
      const probeX = rect.left + rect.width * frac
      if (probeX < 0 || probeX >= window.innerWidth) continue
      const top = document.elementFromPoint(probeX, probeY)
      if (
        top &&
        !ancestor.contains(top) &&
        !top.contains(el) &&
        this.isOpaqueOverlay(el, ancestor, probeX, probeY)
      ) {
        return true
      }
    }
    return false
  }

  private checkVisibility(now: number, reduced: boolean): void {
    const candidates = this.surfaces.filter(
      (s) =>
        s.el.isConnected &&
        this.elementVisibility.get(s.el) !== false &&
        (s.recheck || !(now - (s.shownAt ?? 0) < 500)),
    )
    if (!candidates.length) return
    candidates.sort((a, b) => (a.shownAt ?? -1e9) - (b.shownAt ?? -1e9))
    const budgetStart = performance.now()
    for (const s of candidates) {
      s.recheck = false
      s.shownAt = now
      const el = s.el as Element & {
        checkVisibility?: (opts: {
          opacityProperty: boolean
          visibilityProperty: boolean
        }) => boolean
      }
      const visibleByApi =
        typeof el.checkVisibility !== 'function' ||
        el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      s.shown = visibleByApi && !this.isOccluded(s.el, s.el.getBoundingClientRect())
      if (!reduced && performance.now() - budgetStart > 2) return
    }
  }

  private rescanSurfaces(): boolean {
    const options = this.host.getOptions()
    let matched: Element[] = []
    try {
      matched = [...this.host.container.querySelectorAll(options.surfaces)]
        .filter((el) => !matchesUp(el, options.exclude))
        .slice(0, 200)
    } catch {
      /* ignore */
    }

    const prevByEl = new Map(this.surfaces.map((s) => [s.el, s]))
    if (
      matched.length === this.surfaces.length &&
      matched.every((el, i) => this.surfaces[i].el === el)
    ) {
      return false
    }

    for (const s of this.surfaces) {
      if (s.n) this.initialFillFraction.set(s.el, this.currentFillFraction(s))
    }

    const matchedSet = new Set(matched)
    if (this.visibilityObserver) {
      for (const s of this.surfaces) {
        if (!matchedSet.has(s.el)) this.visibilityObserver.unobserve(s.el)
      }
      for (const el of matched) {
        if (!prevByEl.has(el)) this.visibilityObserver.observe(el)
      }
    }

    this.surfaces = matched.map((el) => prevByEl.get(el) || this.createSurface(el, options))
    return true
  }

  private bakeSurface(
    s: Surface,
    rect: DOMRect,
    fillFraction: number,
    options: Required<SnowfallOptions>,
  ): void {
    s.built = true
    s.n = 0
    s.w = rect.width
    s.ht = rect.height

    let blockers: Element[] = []
    try {
      if (options.blockers) {
        blockers = [...this.host.container.querySelectorAll(options.blockers)]
      }
    } catch {
      /* ignore */
    }

    const baked = bakeSurface({
      el: s.el,
      rect,
      fillFraction,
      options,
      imageCache: this.imageCache,
      isText: s.text,
      isSvg: s.svg,
      blockers,
      waitingHandle: s,
    })
    if (!baked) return

    s.n = baked.n
    s.lx = baked.lx
    s.ly = baked.ly
    s.cap = baked.cap
    s.h = baked.h
    s.hd = baked.hd
    s.nbL = baked.nbL
    s.nbR = baked.nbR
    s.byCol = baked.byCol
    s.radius = baked.radius
    this.dirty = true
  }

  sync(now: number, force = false): void {
    const options = this.host.getOptions()
    if (!options.accumulate) {
      if (!this.surfaces.length) return
      if (this.visibilityObserver) {
        for (const s of this.surfaces) this.visibilityObserver.unobserve(s.el)
      }
      this.surfaces = []
      this.lastSyncTime = -1e9
      this.dirty = true
      return
    }

    if (this.invalidateRequested && now - this.lastRecheckTime >= 50) {
      this.invalidateRequested = false
      this.lastRecheckTime = now
      for (const s of this.surfaces) s.recheck = true
    }

    let rescanned = false
    if (force || now - this.lastSyncTime > 500) {
      this.lastSyncTime = now
      rescanned = this.rescanSurfaces()
      if (rescanned) this.dirty = true
    }

    const reduced = this.host.isReducedMotion()
    if (reduced || !rescanned) {
      this.checkVisibility(now, reduced)
    }

    const viewport = this.host.getViewport()
    const viewportLeft = viewport.left
    const viewportTop = viewport.top
    let builtThisFrame = 0
    let buildWorkMs = 0

    for (const s of this.surfaces) {
      if (!s.el.isConnected) {
        s.visible = false
        continue
      }
      if (this.elementVisibility.get(s.el) === false) {
        if (s.visible) this.forceDraw = true
        s.visible = false
        continue
      }

      const rect = s.el.getBoundingClientRect()
      const left = rect.left - viewportLeft
      const top = rect.top - viewportTop

      const visibleNow =
        !!s.shown &&
        rect.bottom - viewportTop > -(0.5 * viewport.height) &&
        rect.top - viewportTop < 1.5 * viewport.height &&
        rect.width > 0 &&
        rect.height > 0

      if (
        visibleNow &&
        (!s.built || Math.abs(rect.width - s.w) > 0.5 || Math.abs(rect.height - s.ht) > 0.5) &&
        builtThisFrame < 4 &&
        (reduced || (!rescanned && buildWorkMs < 4))
      ) {
        const prevFill = reduced
          ? 1
          : s.n
            ? this.currentFillFraction(s)
            : (this.initialFillFraction.get(s.el) ?? 0)
        const t0 = performance.now()
        this.bakeSurface(s, rect, prevFill, options)
        buildWorkMs += performance.now() - t0
        builtThisFrame++
      }

      let clipL = -1e9
      let clipT = -1e9
      let clipR = 1e9
      let clipB = 1e9
      for (const clipper of s.clippers) {
        const r = clipper.getBoundingClientRect()
        clipL = Math.max(clipL, r.left - viewportLeft)
        clipT = Math.max(clipT, r.top - viewportTop)
        clipR = Math.min(clipR, r.right - viewportLeft)
        clipB = Math.min(clipB, r.bottom - viewportTop)
      }
      const inClip = s.clippers.length === 0 || (top + s.ht > clipT && top < clipB)
      if (s.clippers.length) clipT -= options.maxDepth + 6
      const finalVisible = visibleNow && inClip && clipR > clipL && clipB > clipT

      if (
        left !== s.x ||
        top !== s.y ||
        finalVisible !== s.visible ||
        clipL !== s.clip.l ||
        clipT !== s.clip.t ||
        clipR !== s.clip.r ||
        clipB !== s.clip.b
      ) {
        this.forceDraw = true
      }
      s.x = left
      s.y = top
      s.visible = finalVisible
      s.clip.l = clipL
      s.clip.t = clipT
      s.clip.r = clipR
      s.clip.b = clipB
    }
  }

  tryLand(x: number, yOld: number, yNew: number, radius: number): boolean {
    const options = this.host.getOptions()
    for (const s of this.surfaces) {
      if (!s.visible || !s.n || !s.h || !s.ly || !s.byCol || !s.cap || !s.nbL || !s.nbR || !s.hd) {
        continue
      }
      if (
        x < s.x ||
        x >= s.x + s.w ||
        x < s.clip.l ||
        x > s.clip.r ||
        yNew < s.y - options.maxDepth - 2 ||
        yOld > s.y + s.ht
      ) {
        continue
      }
      const colIdx = Math.floor(x - s.x)
      const points = s.byCol[colIdx]
      if (!points) continue
      for (const p of points) {
        const surfaceY = s.y + s.ly[p] - s.h[p]
        if (yOld < surfaceY && yNew >= surfaceY && surfaceY >= s.clip.t && surfaceY <= s.clip.b) {
          if (Math.random() > options.stick) return false
          this.addSnow(s, p, radius)
          return true
        }
      }
    }
    return false
  }

  private addSnow(s: Surface, pointIdx: number, radius: number): void {
    const options = this.host.getOptions()
    const sigma = Math.max(1, 2 * radius)
    const delta =
      (1.2 * options.accumRate * Math.PI * radius * radius) / (sigma * Math.sqrt(2 * Math.PI))
    const spread = Math.ceil(3 * sigma)
    const { h, cap, nbL, nbR } = s
    if (!h || !cap || !nbL || !nbR) return
    const addAt = (idx: number, dist: number): void => {
      h[idx] = Math.min(cap[idx], h[idx] + delta * Math.exp(-(dist * dist) / (2 * sigma * sigma)))
    }
    addAt(pointIdx, 0)
    for (let p = nbL[pointIdx], dist = 1; p !== -1 && dist <= spread; p = nbL[p], dist++) {
      addAt(p, dist)
    }
    for (let p = nbR[pointIdx], dist = 1; p !== -1 && dist <= spread; p = nbR[p], dist++) {
      addAt(p, dist)
    }
    this.dirty = true
  }

  relax(dt: number): void {
    const rate = Math.min(0.25, 3 * dt)
    for (const s of this.surfaces) {
      if (!s.n || !s.h || !s.hd || !s.cap || !s.nbL || !s.nbR) continue
      const { h, hd, cap, nbL, nbR, n } = s
      let changed = false
      for (let i = 0; i < n; i++) {
        const leftH = nbL[i] >= 0 ? h[nbL[i]] : h[i]
        const rightH = nbR[i] >= 0 ? h[nbR[i]] : h[i]
        hd[i] = h[i] + rate * (leftH + rightH - 2 * h[i])
      }
      for (let i = 0; i < n; i++) {
        const next = Math.min(cap[i], Math.max(0, hd[i]))
        if (Math.abs(next - h[i]) > 0.001) changed = true
        h[i] = next
      }
      if (changed) this.dirty = true
    }
  }

  brush(x0: number, y0: number, x1: number, y1: number, radius: number): BrushedVolume[] {
    const options = this.host.getOptions()
    const result: BrushedVolume[] = []
    const minX = Math.min(x0, x1) - radius
    const maxX = Math.max(x0, x1) + radius
    const minY = Math.min(y0, y1) - radius - options.maxDepth
    const maxY = Math.max(y0, y1) + radius
    const dx = x1 - x0
    const dy = y1 - y0
    const lenSq = dx * dx + dy * dy || 1

    for (const s of this.surfaces) {
      if (!s.visible || !s.n || !s.h || !s.lx || !s.ly || !s.byCol) continue
      if (maxX < s.x || minX > s.x + s.w || maxY < s.y - options.maxDepth || minY > s.y + s.ht) {
        continue
      }
      const colFrom = Math.max(0, Math.floor(minX - s.x))
      const colTo = Math.min(s.byCol.length - 1, Math.ceil(maxX - s.x))
      let groupIdx = -1
      let volSum = 0
      let xSum = 0
      let topY = 0
      const flush = (): void => {
        if (volSum > 0) result.push({ x: xSum / volSum, y: topY, vol: volSum })
        volSum = 0
        xSum = 0
      }
      for (let col = colFrom; col <= colTo; col++) {
        for (const p of s.byCol[col]) {
          const curH = s.h[p]
          if (curH < 0.2) continue
          const px = s.x + s.lx[p]
          const py = s.y + s.ly[p] - curH / 2
          if (px < s.clip.l || px > s.clip.r || py < s.clip.t || py > s.clip.b) {
            continue
          }
          const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / lenSq))
          const dist = Math.hypot(x0 + dx * t - px, y0 + dy * t - py)
          if (dist >= radius + curH / 2) continue
          const remain = curH * Math.min(1, Math.max(0, (dist - curH / 2) / radius))
          const removed = curH - remain
          if (removed <= 0) continue
          const g = Math.floor(col / 8)
          if (g !== groupIdx) {
            flush()
            groupIdx = g
            topY = s.y + s.ly[p] - curH
          }
          volSum += removed
          xSum += px * removed
          topY = Math.min(topY, s.y + s.ly[p] - curH)
          s.h[p] = remain
          this.dirty = true
        }
      }
      flush()
    }
    return result
  }

  draw(ctx: CanvasRenderingContext2D, now: number, force: boolean): void {
    if (!force && !this.forceDraw && (!this.dirty || now - this.lastDrawTime < 66)) {
      return
    }
    this.dirty = false
    this.forceDraw = false
    this.lastDrawTime = now

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)

    const dpr = getAccumDpr()
    for (const s of this.surfaces) {
      if (!s.visible || !s.n || !s.h || !s.hd || !s.nbL || !s.nbR || !s.lx || !s.ly) {
        continue
      }
      const { h, hd, nbL, nbR, lx, ly, n } = s
      for (let i = 0; i < n; i++) {
        const leftH = nbL[i] >= 0 ? h[nbL[i]] : h[i]
        const rightH = nbR[i] >= 0 ? h[nbR[i]] : h[i]
        hd[i] = (leftH + 2 * h[i] + rightH) / 4
      }

      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (s.clippers.length) {
        ctx.beginPath()
        ctx.rect(s.clip.l, s.clip.t, s.clip.r - s.clip.l, s.clip.b - s.clip.t)
        ctx.clip()
      }
      ctx.translate(s.x, s.y)
      ctx.beginPath()
      let hasVisible = false
      for (let i = 0; i < n; i++) {
        if (hd[i] > 0.2) {
          ctx.rect(lx[i] - 0.55, ly[i] - hd[i], 1.1, hd[i] + 0.6)
          hasVisible = true
        }
      }
      if (hasVisible) {
        ctx.fillStyle = `rgb(${this.host.getOptions().flakeRgb})`
        ctx.shadowColor = 'rgba(0,8,22,0.35)'
        ctx.shadowBlur = 3 * dpr
        ctx.shadowOffsetY = 1.5 * dpr
        ctx.fill()
        ctx.shadowColor = 'transparent'
        ctx.beginPath()
        for (let i = 0; i < n; i++) {
          if (hd[i] > 0.2) {
            ctx.rect(lx[i] - 0.55, ly[i] - hd[i], 1.1, Math.min(hd[i], 1.3))
          }
        }
        ctx.fillStyle = 'rgba(255,255,255,0.35)'
        ctx.fill()
      }
      ctx.restore()
    }
  }

  build(initialFill?: number): void {
    for (const s of this.surfaces) {
      this.initialFillFraction.set(
        s.el,
        initialFill !== undefined ? initialFill : this.currentFillFraction(s),
      )
    }
    if (this.visibilityObserver) {
      for (const s of this.surfaces) this.visibilityObserver.unobserve(s.el)
    }
    this.surfaces = []
    this.lastSyncTime = -1e9
    this.dirty = true
    this.sync(performance.now(), true)
  }

  invalidate(): void {
    this.invalidateRequested = true
  }

  clear(): void {
    for (const s of this.surfaces) s.h?.fill(0)
    this.dirty = true
  }

  fill(): void {
    for (const s of this.surfaces) {
      if (s.h && s.cap) s.h.set(s.cap)
    }
    this.dirty = true
  }

  dispose(): void {
    this.visibilityObserver?.disconnect()
    this.imageCache.detach()
  }
}
