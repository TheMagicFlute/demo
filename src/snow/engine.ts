// src/snow/engine.ts
// Snowfall 主入口。协调 FluidField / CanvasRenderer / SurfaceManager，
// 管理 rAF 循环、粒子数组、事件监听、生命周期。
// 对照 ./types.ts 的 SnowfallInstance 公开接口。

import { DEFAULT_OPTIONS, FLAKE_LAYERS, QUALITY_TIERS, EXTRA_PARTICLE_CAPACITY } from './constants'
import { computeFlakeCount, getTier, getTargetFps, lerp, median } from './utils'
import { FluidField } from './fluid'
import { CanvasRenderer } from './renderer'
import { SurfaceManager } from './surface-manager'
import type { SnowfallInstance, SnowfallOptions, SnowfallStats } from './types'

/** 鼠标状态（用于计算指针速度、判断是否在容器内）。 */
interface PointerState {
  x: number
  y: number
  t: number
  inside: boolean
}

export function createSnowfall(
  container: HTMLElement,
  userOptions: SnowfallOptions = {},
): SnowfallInstance {
  const options: Required<SnowfallOptions> = { ...DEFAULT_OPTIONS, ...userOptions }
  const { fixed } = options

  if (!fixed) {
    if (getComputedStyle(container).position === 'static') {
      container.style.position = 'relative'
    }
    container.style.isolation = 'isolate'
  }

  const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const supportsFinePointer = matchMedia('(hover: hover) and (pointer: fine)').matches

  const renderer = new CanvasRenderer({ container, fixed, options })

  interface NavigatorWithMemory extends Navigator {
    deviceMemory?: number
  }
  const nav = navigator as NavigatorWithMemory
  const lowMemory = !!nav.deviceMemory && nav.deviceMemory <= 4
  const lowCores = !!navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4
  let tierIndex = lowMemory || lowCores ? 1 : 0
  let reducedMotionDegrade = false
  let tabVisible = document.visibilityState === 'visible'
  let containerVisible = true
  let enabled = true

  const stats: SnowfallStats = {
    state: 'init',
    fps: 0,
    workMs: 0,
    flakes: 0,
    tier: tierIndex,
    landed: 0,
  }

  const isReducedMotion = (): boolean =>
    options.forceReducedMotion || prefersReducedMotion.matches || reducedMotionDegrade

  const surfaceManager = new SurfaceManager({
    container,
    getOptions: () => options,
    getFixed: () => fixed,
    getViewport: () => {
      const bounds = renderer.getBounds()
      return {
        width: renderer.getWidth(),
        height: renderer.getHeight(),
        left: bounds.left,
        top: bounds.top,
      }
    },
    isReducedMotion,
  })

  // 容器 DOM 组装
  const wrapper = document.createElement('div')
  wrapper.setAttribute('aria-hidden', 'true')
  wrapper.style.cssText =
    (fixed
      ? `position:fixed;inset:0;z-index:${options.zIndex};`
      : 'position:absolute;inset:0;z-index:-1;') +
    'overflow:hidden;pointer-events:none;opacity:0;transition:opacity 1s ease-out;'
  wrapper.append(renderer.bokehCanvas, renderer.mainCanvas)
  if (fixed) {
    renderer.accumCanvas.style.position = 'fixed'
    renderer.accumCanvas.style.zIndex = String(options.zIndex)
    document.body.append(wrapper, renderer.accumCanvas)
  } else {
    container.prepend(wrapper)
    container.append(renderer.accumCanvas)
  }

  // 粒子数组
  const { maxFlakes } = options
  const totalCapacity = maxFlakes + EXTRA_PARTICLE_CAPACITY
  const posX = new Float32Array(totalCapacity)
  const posY = new Float32Array(totalCapacity)
  const velX = new Float32Array(totalCapacity)
  const velY = new Float32Array(totalCapacity)
  const radius = new Float32Array(totalCapacity)
  const baseSpeed = new Float32Array(totalCapacity)
  const phase = new Float32Array(totalCapacity)
  const freq = new Float32Array(totalCapacity)
  const layerIdx = new Uint8Array(totalCapacity)
  let extraCount = 0

  let viewportWidth = 1
  let viewportHeight = 1

  let rafId = 0
  let lastFrameTime = 0
  let elapsed = 0
  let lastBokehTime = -1

  let fpsCounter = 0
  let fpsEpoch = performance.now()

  // 自动降级状态
  let autoQualityWarm = 1200
  const autoQualityWorks: number[] = []
  const autoQualityGaps: number[] = []
  let autoQualityAcc = 0

  const fluid = new FluidField(
    () => renderer.getWidth(),
    () => renderer.getHeight(),
  )

  const pointerState: PointerState = { x: 0, y: 0, t: 0, inside: false }

  function spawnFlake(i: number, scatter: boolean): void {
    const layer = FLAKE_LAYERS[layerIdx[i]]
    radius[i] = lerp(layer.radius[0], layer.radius[1], Math.random()) * options.size
    baseSpeed[i] = lerp(layer.speed[0], layer.speed[1], Math.random())
    phase[i] = Math.random() * Math.PI * 2
    freq[i] = 0.5 + Math.random()
    posX[i] = Math.random() * viewportWidth
    posY[i] = scatter ? Math.random() * viewportHeight : -(2 * radius[i]) - 40 * Math.random()
    velX[i] = 0
    velY[i] = baseSpeed[i] * options.speed
  }

  function assignLayers(): void {
    const shares = FLAKE_LAYERS.map((l) => (l.name !== 'bokeh' || options.bokeh ? l.share : 0))
    const total = shares.reduce((a, b) => a + b, 0)
    for (let i = 0; i < maxFlakes; i++) {
      const r = (0.6180339887 * i) % 1
      let acc = 0
      let layer = 0
      for (; layer < FLAKE_LAYERS.length && !(r < (acc += shares[layer] / total)); layer++);
      layerIdx[i] = Math.min(layer, FLAKE_LAYERS.length - 1)
    }
  }

  function respawnAll(): void {
    for (let i = 0; i < maxFlakes; i++) spawnFlake(i, true)
    extraCount = 0
  }

  function resize(force = true): boolean {
    const tier = getTier(tierIndex, options.autoQuality, QUALITY_TIERS)
    const result = renderer.resize(force, tier)
    if (!result.changed) return false
    const newWidth = renderer.getWidth()
    const newHeight = renderer.getHeight()
    const scaleX = newWidth / result.prevWidth
    const scaleY = newHeight / result.prevHeight
    for (let i = 0; i < totalCapacity; i++) {
      posX[i] *= scaleX
      posY[i] *= scaleY
    }
    viewportWidth = newWidth
    viewportHeight = newHeight
    return true
  }

  function simulateStep(dt: number): void {
    elapsed += dt
    fluid.step(dt)

    const tier = getTier(tierIndex, options.autoQuality, QUALITY_TIERS)
    const flakeCount = computeFlakeCount(options, viewportWidth, viewportHeight, tier)
    const globalWind =
      options.wind * (0.6 * Math.sin(0.13 * elapsed) + 0.4 * Math.sin(0.37 * elapsed + 1.3) + 0.3)
    const speedLerp = 1 - Math.exp(-dt / 0.4)
    const accumulationActive = options.accumulate && surfaceManager.count > 0

    const updateParticle = (i: number): boolean => {
      const layer = FLAKE_LAYERS[layerIdx[i]]
      const windSample = fluid.sampleAt(posX[i], posY[i])
      const targetVx =
        (globalWind + windSample.x) * layer.wind +
        layer.sway * Math.cos(elapsed * freq[i] + phase[i])
      const targetVy = baseSpeed[i] * options.speed + windSample.y * layer.wind
      velX[i] += (targetVx - velX[i]) * speedLerp
      velY[i] += (targetVy - velY[i]) * speedLerp
      const oldY = posY[i]
      posX[i] += velX[i] * dt
      posY[i] += velY[i] * dt
      if (
        accumulationActive &&
        layer.lands &&
        surfaceManager.tryLand(posX[i], oldY, posY[i], radius[i])
      ) {
        stats.landed++
        return true
      }
      return false
    }

    for (let i = 0; i < flakeCount; i++) {
      const landed = updateParticle(i)
      const r = radius[i]
      if (posX[i] < -(2 * r)) posX[i] += viewportWidth + 4 * r
      else if (posX[i] > viewportWidth + 2 * r) posX[i] -= viewportWidth + 4 * r
      if (landed || posY[i] > viewportHeight + 2 * r) {
        spawnFlake(i, false)
      }
    }

    for (let i = extraCount - 1; i >= 0; i--) {
      const idx = maxFlakes + i
      if (
        updateParticle(idx) ||
        posY[idx] > viewportHeight + 4 ||
        posX[idx] < -10 ||
        posX[idx] > viewportWidth + 10
      ) {
        const lastIdx = maxFlakes + extraCount - 1
        if (idx !== lastIdx) {
          posX[idx] = posX[lastIdx]
          posY[idx] = posY[lastIdx]
          velX[idx] = velX[lastIdx]
          velY[idx] = velY[lastIdx]
          radius[idx] = radius[lastIdx]
          baseSpeed[idx] = baseSpeed[lastIdx]
          phase[idx] = phase[lastIdx]
          freq[idx] = freq[lastIdx]
          layerIdx[idx] = layerIdx[lastIdx]
        }
        extraCount--
      }
    }

    if (options.accumulate) surfaceManager.relax(dt)
    stats.flakes = flakeCount + extraCount
  }

  function applyStaticMode(): void {
    stats.state = reducedMotionDegrade ? 'static（性能降级）' : 'static（reduced-motion）'
    stats.fps = 0
    resize(true)
    const tier = getTier(tierIndex, options.autoQuality, QUALITY_TIERS)
    const count = Math.round(0.6 * computeFlakeCount(options, viewportWidth, viewportHeight, tier))
    for (let i = 0; i < count; i++) spawnFlake(i, true)
    extraCount = 0
    surfaceManager.sync(performance.now(), true)
    if (options.accumulate) surfaceManager.fill()
    else surfaceManager.clear()
    renderer.drawBokeh(0)
    renderer.drawMainLayer(count, 0, layerIdx, posX, posY, radius, maxFlakes)
    surfaceManager.draw(renderer.accumCtx, performance.now(), true)
    stats.flakes = count
  }

  function restartAnimation(): void {
    cancelAnimationFrame(rafId)
    rafId = 0
    lastFrameTime = 0

    wrapper.style.display = enabled ? '' : 'none'
    renderer.accumCanvas.style.display = enabled ? '' : 'none'

    if (!enabled) {
      stats.state = 'off（已关闭）'
      stats.fps = 0
      return
    }

    wrapper.style.transition = isReducedMotion() ? 'none' : ''
    wrapper.style.opacity = String(options.opacity)
    renderer.accumCanvas.style.opacity = String(options.opacity)

    if (isReducedMotion()) {
      applyStaticMode()
      return
    }
    if (!tabVisible) {
      stats.state = 'paused（标签页隐藏）'
      return
    }
    if (!containerVisible) {
      stats.state = 'paused（离开视口）'
      return
    }
    stats.state = 'running'
    rafId = requestAnimationFrame(animationLoop)
  }

  function animationLoop(now: number): void {
    rafId = requestAnimationFrame(animationLoop)

    const targetMs =
      1000 / getTargetFps(options.fpsCap, options.autoQuality, tierIndex, QUALITY_TIERS)
    if (lastFrameTime && now - lastFrameTime < targetMs - 2) return

    const frameGap = lastFrameTime ? now - lastFrameTime : targetMs
    const dt = lastFrameTime ? Math.min(0.1, frameGap / 1000) : 0
    lastFrameTime = now

    const workStart = performance.now()
    surfaceManager.sync(now)
    simulateStep(dt)

    const tier = getTier(tierIndex, options.autoQuality, QUALITY_TIERS)
    const flakeCount = computeFlakeCount(options, viewportWidth, viewportHeight, tier)
    renderer.drawMainLayer(flakeCount, extraCount, layerIdx, posX, posY, radius, maxFlakes)
    if (now - lastBokehTime > 100) {
      renderer.drawBokeh(elapsed)
      lastBokehTime = now
    }
    surfaceManager.draw(renderer.accumCtx, now, false)

    const workMs = performance.now() - workStart
    updateAutoQuality(workMs, frameGap)

    fpsCounter++
    if (now - fpsEpoch > 500) {
      stats.fps = Math.round((1000 * fpsCounter) / (now - fpsEpoch))
      fpsCounter = 0
      fpsEpoch = now
    }
  }

  function updateAutoQuality(workMs: number, frameGap: number): void {
    stats.workMs = 0.9 * stats.workMs + 0.1 * workMs
    if (!options.autoQuality) return
    if (frameGap > 250 || document.hidden) {
      autoQualityWorks.length = 0
      autoQualityGaps.length = 0
      autoQualityAcc = 0
      return
    }
    if (autoQualityWarm > 0) {
      autoQualityWarm -= frameGap
      return
    }
    autoQualityWorks.push(workMs)
    autoQualityGaps.push(frameGap)
    autoQualityAcc += frameGap
    if (autoQualityAcc < 2000 || autoQualityWorks.length < 8) return
    const targetMs =
      1000 / getTargetFps(options.fpsCap, options.autoQuality, tierIndex, QUALITY_TIERS)
    const shouldDegrade =
      median(autoQualityWorks) > 0.2 * targetMs || median(autoQualityGaps) > 1.6 * targetMs
    autoQualityWorks.length = 0
    autoQualityGaps.length = 0
    autoQualityAcc = 0
    if (shouldDegrade) {
      stats.tier = ++tierIndex
      autoQualityWarm = 1200
      if (tierIndex >= QUALITY_TIERS.length) {
        reducedMotionDegrade = true
        restartAnimation()
      } else {
        resize()
      }
    }
  }

  function onPointerMove(e: PointerEvent): void {
    if (!options.interactive || isReducedMotion()) return
    const bounds = renderer.getBounds()
    const x = e.clientX - bounds.left
    const y = e.clientY - bounds.top
    const now = performance.now()
    const inside = x >= 0 && y >= 0 && x <= bounds.width && y <= bounds.height

    if (inside && pointerState.inside) {
      const dt = Math.max(8, now - pointerState.t) / 1000
      let vx = (x - pointerState.x) / dt
      let vy = (y - pointerState.y) / dt
      const speed = Math.hypot(vx, vy)
      if (speed > 1500) {
        vx *= 1500 / speed
        vy *= 1500 / speed
      }
      fluid.injectAt(x, y, 0.5 * vx, 0.5 * vy)

      if (options.accumulate) {
        const brushed = surfaceManager.brush(pointerState.x, pointerState.y, x, y, 12)
        for (const vol of brushed) {
          let remaining = vol.vol
          while (remaining > 0 && extraCount < EXTRA_PARTICLE_CAPACITY) {
            const idx = maxFlakes + extraCount++
            layerIdx[idx] = Math.random() < 0.6 ? 2 : 3
            spawnFlake(idx, false)
            remaining -= 1.2 * Math.PI * radius[idx] * radius[idx] * 0.6
            posX[idx] = vol.x + (Math.random() - 0.5) * 8
            posY[idx] = vol.y
            const angle = Math.atan2(-Math.abs(vy) - 200, vx) + (Math.random() - 0.5) * 0.9
            const speedInit = Math.min(260, 60 + 0.15 * speed) * (0.6 + 0.8 * Math.random())
            velX[idx] = Math.cos(angle) * speedInit
            velY[idx] = Math.sin(angle) * speedInit
          }
        }
      }
    }
    pointerState.x = x
    pointerState.y = y
    pointerState.t = now
    pointerState.inside = inside
  }

  const onPointerLeave = (): void => {
    pointerState.inside = false
  }

  if (supportsFinePointer) {
    addEventListener('pointermove', onPointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
  }

  const onVisibilityChange = (): void => {
    tabVisible = document.visibilityState === 'visible'
    restartAnimation()
  }
  document.addEventListener('visibilitychange', onVisibilityChange)

  const containerVisibilityObserver = new IntersectionObserver((entries) => {
    containerVisible = entries[entries.length - 1].isIntersecting
    restartAnimation()
  })
  if (!fixed) containerVisibilityObserver.observe(container)

  const onScrollStaticDraw = (): void => {
    if (enabled && isReducedMotion()) {
      surfaceManager.sync(performance.now())
      surfaceManager.draw(renderer.accumCtx, performance.now(), false)
    }
  }

  let staticDrawTimer = 0
  function resizeAndRedraw(): void {
    const now = performance.now()
    resize(false)
    surfaceManager.sync(now, true)
    surfaceManager.draw(renderer.accumCtx, now, true)
    clearTimeout(staticDrawTimer)
    if (isReducedMotion()) {
      staticDrawTimer = window.setTimeout(applyStaticMode, 120)
    }
  }

  if (fixed) {
    addEventListener('scroll', onScrollStaticDraw, { passive: true })
    addEventListener('resize', resizeAndRedraw)
  }

  const onReducedMotionChange = (): void => {
    restartAnimation()
  }
  prefersReducedMotion.addEventListener('change', onReducedMotionChange)

  const resizeObserver = new ResizeObserver(resizeAndRedraw)
  resizeObserver.disconnect()
  resizeObserver.observe(fixed ? document.documentElement : container)

  const mutationObserver = new MutationObserver(() => surfaceManager.invalidate())
  mutationObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'open', 'data-state'],
  })

  const staticRefreshInterval = window.setInterval(() => {
    if (enabled && isReducedMotion() && tabVisible) {
      const now = performance.now()
      surfaceManager.sync(now)
      surfaceManager.draw(renderer.accumCtx, now, false)
    }
  }, 250)

  viewportWidth = renderer.getWidth()
  viewportHeight = renderer.getHeight()
  assignLayers()
  resize()
  respawnAll()

  let destroyed = false
  ;(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    if (destroyed) return
    surfaceManager.build(0)
    restartAnimation()
  })

  return {
    stats,
    set(newOptions: Partial<SnowfallOptions>) {
      const prev = { ...options }
      Object.assign(options, newOptions)

      if (newOptions.bokeh !== undefined && newOptions.bokeh !== prev.bokeh) {
        assignLayers()
        respawnAll()
      }
      if (newOptions.size !== undefined && newOptions.size !== prev.size) {
        for (let i = 0; i < maxFlakes; i++) {
          radius[i] *= options.size / prev.size
        }
      }
      if (newOptions.autoQuality === true && !prev.autoQuality) {
        reducedMotionDegrade = false
      }
      if (newOptions.maxDepth !== undefined) {
        surfaceManager.build()
      }
      if (newOptions.surfaces !== undefined || newOptions.textSurfaces !== undefined) {
        surfaceManager.build(0)
      } else if (newOptions.textMinSize !== undefined) {
        surfaceManager.build()
      }
      if (newOptions.flakeRgb !== undefined && newOptions.flakeRgb !== prev.flakeRgb) {
        surfaceManager.draw(renderer.accumCtx, performance.now(), true)
      }
      resize()
      restartAnimation()
    },
    simulate(seconds = 10) {
      if (isReducedMotion()) return
      surfaceManager.sync(performance.now(), true)
      for (let i = 0; i < 30 * seconds; i++) simulateStep(1 / 30)
      const tier = getTier(tierIndex, options.autoQuality, QUALITY_TIERS)
      renderer.drawMainLayer(
        computeFlakeCount(options, viewportWidth, viewportHeight, tier),
        extraCount,
        layerIdx,
        posX,
        posY,
        radius,
        maxFlakes,
      )
      renderer.drawBokeh(elapsed)
      surfaceManager.draw(renderer.accumCtx, performance.now(), true)
    },
    replay() {
      enabled = true
      extraCount = 0
      elapsed = 0
      for (let i = 0; i < maxFlakes; i++) {
        spawnFlake(i, false)
        posY[i] -= Math.random() * viewportHeight
      }
      surfaceManager.sync(performance.now(), true)
      surfaceManager.clear()
      renderer.mainCtx.clearRect(0, 0, renderer.mainCanvas.width, renderer.mainCanvas.height)
      renderer.bokehCtx.clearRect(0, 0, renderer.bokehCanvas.width, renderer.bokehCanvas.height)
      surfaceManager.draw(renderer.accumCtx, performance.now(), true)
      restartAnimation()
    },
    setEnabled(v: boolean) {
      enabled = !!v
      restartAnimation()
    },
    get enabled() {
      return enabled
    },
    rebuildSurfaces() {
      surfaceManager.build()
      surfaceManager.draw(renderer.accumCtx, performance.now(), true)
    },
    get options() {
      return { ...options }
    },
    clearSnow() {
      surfaceManager.clear()
      surfaceManager.draw(renderer.accumCtx, performance.now(), true)
    },
    fillSnow() {
      surfaceManager.fill()
      surfaceManager.draw(renderer.accumCtx, performance.now(), true)
    },
    destroy() {
      destroyed = true
      cancelAnimationFrame(rafId)
      surfaceManager.dispose()
      containerVisibilityObserver.disconnect()
      resizeObserver.disconnect()
      mutationObserver.disconnect()
      clearTimeout(staticDrawTimer)
      clearInterval(staticRefreshInterval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      prefersReducedMotion.removeEventListener('change', onReducedMotionChange)
      removeEventListener('pointermove', onPointerMove)
      removeEventListener('scroll', onScrollStaticDraw)
      removeEventListener('resize', resizeAndRedraw)
      document.documentElement.removeEventListener('pointerleave', onPointerLeave)
      wrapper.remove()
      renderer.accumCanvas.remove()
    },
  }
}
