// src/snow/image-cache.ts
// 图片可读性缓存 + objectFit 绘制 + SVG 序列化图片缓存。
// 图片 load 事件清缓存后，通过 onImageLoaded 回调通知 SurfaceManager 重新烘焙。

export interface SvgWaitingSurface {
  built: boolean
}

export interface SvgImageEntry {
  img: HTMLImageElement
  ready: boolean
  failed?: boolean
  waiting: Set<SvgWaitingSurface>
}

export class ImageCache {
  private readonly readableCache = new WeakMap<HTMLImageElement, boolean>()
  private readonly svgCache = new Map<string, SvgImageEntry>()
  private onImageLoaded: ((img: HTMLImageElement) => void) | null = null

  attach(onImageLoaded: (img: HTMLImageElement) => void): void {
    this.onImageLoaded = onImageLoaded
    document.addEventListener('load', this.handleLoad, true)
  }

  detach(): void {
    document.removeEventListener('load', this.handleLoad, true)
    this.onImageLoaded = null
    this.svgCache.clear()
  }

  private handleLoad = (e: Event): void => {
    const { target } = e
    if (!(target instanceof HTMLImageElement)) return
    this.readableCache.delete(target)
    this.onImageLoaded?.(target)
  }

  /** 检查图片是否可读（能绘制到 canvas 而不 taint）。 */
  isReadable(img: HTMLImageElement): boolean {
    if (!img.complete || !img.naturalWidth) return false
    const cached = this.readableCache.get(img)
    if (cached !== undefined) return cached
    let readable = false
    try {
      const probe = document.createElement('canvas')
      probe.width = probe.height = 4
      const ctx = probe.getContext('2d')!
      ctx.drawImage(img, 0, 0, 4, 4)
      ctx.getImageData(0, 0, 1, 1)
      readable = true
    } catch {
      readable = false
    }
    this.readableCache.set(img, readable)
    return readable
  }

  /** 按 objectFit / objectPosition 把图片绘制到 ctx。 */
  drawWithObjectFit(ctx: CanvasRenderingContext2D, img: HTMLImageElement, rect: DOMRect): void {
    const style = getComputedStyle(img)
    const fit = style.objectFit
    const natW = img.naturalWidth
    const natH = img.naturalHeight
    let drawW = rect.width
    let drawH = rect.height

    if (fit === 'contain' || fit === 'scale-down') {
      let scale = Math.min(rect.width / natW, rect.height / natH)
      if (fit === 'scale-down') scale = Math.min(1, scale)
      drawW = natW * scale
      drawH = natH * scale
    } else if (fit === 'cover') {
      const scale = Math.max(rect.width / natW, rect.height / natH)
      drawW = natW * scale
      drawH = natH * scale
    } else if (fit === 'none') {
      drawW = natW
      drawH = natH
    }

    const resolvePos = (value: string, range: number): number =>
      value.endsWith('%') ? (range * parseFloat(value)) / 100 : parseFloat(value) || 0
    const [posX = '50%', posY = '50%'] = style.objectPosition.split(' ')
    const dx = rect.left + resolvePos(posX, rect.width - drawW)
    const dy = rect.top + resolvePos(posY, rect.height - drawH)

    const needClip = fit === 'cover' || fit === 'none'
    if (needClip) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(rect.left, rect.top, rect.width, rect.height)
      ctx.clip()
    }
    ctx.drawImage(img, dx, dy, drawW, drawH)
    if (needClip) ctx.restore()
  }

  /** 获取 SVG 序列化后的 Image。已存在则复用。 */
  getSvgImage(
    svgEl: SVGSVGElement,
    rect: DOMRect,
    waitingSurface: SvgWaitingSurface,
  ): SvgImageEntry {
    const clone = svgEl.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(Math.round(rect.width)))
    clone.setAttribute('height', String(Math.round(rect.height)))
    const serialized = new XMLSerializer().serializeToString(clone)

    let entry = this.svgCache.get(serialized)
    if (!entry) {
      const img = new Image()
      const created: SvgImageEntry = { img, ready: false, waiting: new Set() }
      entry = created
      this.svgCache.set(serialized, created)
      const onDone = (): void => {
        created.ready = true
        for (const s of created.waiting) s.built = false
        created.waiting.clear()
      }
      img.onload = onDone
      img.onerror = () => {
        created.failed = true
        onDone()
      }
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized)
    }
    if (!entry.ready) entry.waiting.add(waitingSurface)
    return entry
  }
}
