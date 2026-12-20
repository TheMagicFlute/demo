// src/snow/useSnowfall.ts
// 组合式函数：挂载/销毁引擎、处理主题、降级、开关持久化。

import { ref, shallowRef, watch, onMounted, onBeforeUnmount, type Ref, type ShallowRef } from 'vue'
import type { SnowfallInstance, SnowfallOptions, SnowfallStats } from './types'

const STORAGE_KEY = 'snowfall:enabled'

export interface UseSnowfallOptions {
  /** 总开关（false 时不创建实例）。默认 true。 */
  enabled?: Ref<boolean>
  /** 覆盖引擎选项（与默认配置合并）。 */
  options?: Partial<SnowfallOptions>
  /** 主题：'light' | 'dark'。决定雪花颜色。 */
  theme?: Readonly<Ref<'light' | 'dark'>>
  /** 是否允许通过 URL ?snow=off / localStorage 关闭。默认 true。 */
  allowUserToggle?: boolean
  /** 挂载容器。默认 document.body。 */
  container?: () => HTMLElement
}

export interface UseSnowfallReturn {
  /** 引擎实例（挂载后可用）。 */
  instance: ShallowRef<SnowfallInstance | null>
  /** 实时统计（直接读 instance.value?.stats）。 */
  stats: Ref<SnowfallStats | null>
  /** 当前是否启用（用户层）。 */
  enabled: Ref<boolean>
  /** 切换开关并持久化。 */
  toggle: (v?: boolean) => void
  /** 手动重建表面（DOM 结构变化后调用）。 */
  rebuildSurfaces: () => void
}

/** 个人主页基线配置：桌面端交互 + 积雪，触屏端纯 canvas。 */
const BASE_OPTIONS: SnowfallOptions = {
  fixed: true,
  palette: 'off', // 个人主页不需要背景光晕
  density: 5,
  size: 0.7,
  speed: 1,
  wind: 18,
  opacity: 0.85,
  dprCap: 1.5, // 关键：控内存
  maxDepth: 4,
  accumRate: 1,
  textMinSize: 20,
}

/** 触屏降级：只飘雪、不堆积、不交互。 */
const TOUCH_OPTIONS: Partial<SnowfallOptions> = {
  accumulate: false,
  interactive: false,
  dprCap: 1.5,
}

const LIGHT_RGB = '120,146,184'
const DARK_RGB = '238,244,255'

function readEnabled(allowToggle: boolean): boolean {
  if (!allowToggle) return true
  try {
    const url = new URL(location.href)
    if (url.searchParams.get('snow') === 'off') return false
    if (url.searchParams.get('snow') === 'on') return true
  } catch {
    /* ignore */
  }
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === '0') return false
    if (v === '1') return true
  } catch {
    /* ignore */
  }
  return true
}

function writeEnabled(v: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, v ? '1' : '0')
  } catch {
    /* ignore */
  }
}

export function useSnowfall(opts: UseSnowfallOptions = {}): UseSnowfallReturn {
  const allowToggle = opts.allowUserToggle !== false
  const enabled = opts.enabled ?? ref<boolean>(readEnabled(allowToggle))
  const instance = shallowRef<SnowfallInstance | null>(null)
  const stats = ref<SnowfallStats | null>(null)
  const themeRef = opts.theme ?? ref<'light' | 'dark'>('dark')

  let disposed = false
  let loader: Promise<void> | null = null
  let statsTimer: number | null = null

  function currentFlakeRgb(): string {
    return themeRef.value === 'light' ? LIGHT_RGB : DARK_RGB
  }

  async function mount(): Promise<void> {
    if (disposed || instance.value) return
    if (typeof window === 'undefined') return

    // 动态 import：引擎 chunk 单独拆出，首屏不下载
    const mod = await import('./engine')
    if (disposed || instance.value || !enabled.value) return

    const isCoarse = window.matchMedia('(pointer: coarse)').matches
    const options: SnowfallOptions = {
      ...BASE_OPTIONS,
      ...opts.options,
      ...(isCoarse ? TOUCH_OPTIONS : null),
      flakeRgb: currentFlakeRgb(),
    }

    const container = (opts.container ?? (() => document.body))()
    const inst = mod.createSnowfall(container, options)
    instance.value = inst
    stats.value = { ...inst.stats }

    // Engine mutates stats in place, so publish a fresh snapshot for Vue.
    statsTimer = window.setInterval(() => {
      if (instance.value) stats.value = { ...instance.value.stats }
    }, 500)
  }

  function unmount(): void {
    if (statsTimer !== null) {
      clearInterval(statsTimer)
      statsTimer = null
    }
    instance.value?.destroy()
    instance.value = null
    stats.value = null
  }

  // 引擎加载是异步的；enabled 翻转时挂载/卸载
  watch(
    enabled,
    (v) => {
      if (v) {
        if (!loader) {
          loader = mount().finally(() => {
            loader = null
          })
        }
      } else {
        unmount()
      }
    },
    { immediate: false },
  )

  // 主题变化：热更新 flakeRgb（不重建粒子）
  watch(themeRef, () => {
    instance.value?.set({ flakeRgb: currentFlakeRgb() })
  })

  onMounted(() => {
    if (enabled.value) {
      loader = mount().finally(() => {
        loader = null
      })
    }
  })

  onBeforeUnmount(() => {
    disposed = true
    unmount()
  })

  function toggle(v?: boolean): void {
    enabled.value = typeof v === 'boolean' ? v : !enabled.value
    if (allowToggle) writeEnabled(enabled.value)
  }

  function rebuildSurfaces(): void {
    instance.value?.rebuildSurfaces()
  }

  return { instance, stats, enabled, toggle, rebuildSurfaces }
}
