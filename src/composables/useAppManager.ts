import { ref, shallowRef } from 'vue'
import type { SnowfallStats } from '../snow/types'
import { setTheme as applyTheme } from '../assets/utils'

export type SiteTheme = 'dark' | 'light'

export const SNOWFALL_ACTIVE_PERIODS = [
  { startMonth: 12, startDay: 1, endMonth: 1, endDay: 7 },
] as const

const THEME_STORAGE_KEY = 'theme'
const SNOWFALL_STORAGE_KEY = 'snowfall:enabled'
const SIDEBAR_STORAGE_KEY = 'site-manager:expanded'

function readTheme(): SiteTheme {
  return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark'
}

function isSnowfallSeason(date: Date): boolean {
  const current = (date.getMonth() + 1) * 100 + date.getDate()
  return SNOWFALL_ACTIVE_PERIODS.some(({ startMonth, startDay, endMonth, endDay }) => {
    const start = startMonth * 100 + startDay
    const end = endMonth * 100 + endDay
    return start <= end ? current >= start && current <= end : current >= start || current <= end
  })
}

function readSnowfallEnabled(): boolean {
  const saved = localStorage.getItem(SNOWFALL_STORAGE_KEY)
  if (saved === '1') return true
  if (saved === '0') return false

  const requested = new URL(window.location.href).searchParams.get('snow')
  if (requested === 'on') return true
  if (requested === 'off') return false

  return isSnowfallSeason(new Date())
}

const theme = ref<SiteTheme>(readTheme())
const snowfallEnabled = ref(readSnowfallEnabled())
const sidebarExpanded = ref(localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1')
export const snowfallStats = shallowRef<SnowfallStats | null>(null)

let rebuildSnowfallHandler = (): void => {}

applyTheme(theme.value)

export function useAppManager() {
  function setTheme(nextTheme: SiteTheme): void {
    theme.value = nextTheme
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
    applyTheme(nextTheme)
  }

  function toggleTheme(): void {
    setTheme(theme.value === 'dark' ? 'light' : 'dark')
  }

  function setSnowfallEnabled(enabled: boolean): void {
    snowfallEnabled.value = enabled
    localStorage.setItem(SNOWFALL_STORAGE_KEY, enabled ? '1' : '0')
  }

  function toggleSnowfall(): void {
    setSnowfallEnabled(!snowfallEnabled.value)
  }

  function toggleSidebar(): void {
    sidebarExpanded.value = !sidebarExpanded.value
    localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarExpanded.value ? '1' : '0')
  }

  return {
    theme,
    snowfallEnabled,
    sidebarExpanded,
    snowfallStats,
    setTheme,
    toggleTheme,
    setSnowfallEnabled,
    toggleSnowfall,
    toggleSidebar,
    rebuildSnowfall: () => rebuildSnowfallHandler(),
    setRebuildSnowfallHandler: (handler: () => void) => {
      rebuildSnowfallHandler = handler
    },
  }
}
