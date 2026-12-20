<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useSnowfall } from '../snow/useSnowfall'
import { useAppManager } from '../composables/useAppManager'

const {
  theme,
  snowfallEnabled,
  sidebarExpanded,
  snowfallStats,
  setTheme,
  setSnowfallEnabled,
  toggleSidebar,
  setRebuildSnowfallHandler,
} = useAppManager()
const route = useRoute()

const snowfall = useSnowfall({
  enabled: snowfallEnabled,
  theme,
  allowUserToggle: false,
})

watch(
  snowfall.stats,
  (stats) => {
    snowfallStats.value = stats
  },
  { immediate: true },
)

setRebuildSnowfallHandler(snowfall.rebuildSurfaces)
onBeforeUnmount(() => {
  setRebuildSnowfallHandler(() => {})
})

watch(
  () => route.meta.title,
  (title) => {
    const appTitle = "TheMagicFlute's - Vue3 Page Demo"
    document.title = typeof title === 'string' ? `${title} | ${appTitle}` : appTitle
  },
  { immediate: true },
)

function updateTheme(event: Event): void {
  const input = event.target
  if (input instanceof HTMLInputElement) {
    setTheme(input.checked ? 'dark' : 'light')
  }
}

function updateSnowfall(event: Event): void {
  const input = event.target
  if (input instanceof HTMLInputElement) {
    setSnowfallEnabled(input.checked)
  }
}
</script>

<template>
  <aside
    class="site-manager"
    :class="[theme, { expanded: sidebarExpanded }]"
    :data-snow-surface="sidebarExpanded ? 'box' : undefined"
  >
    <button
      class="manager-toggle"
      type="button"
      :aria-expanded="sidebarExpanded"
      :aria-label="sidebarExpanded ? '收起全局设置' : '展开全局设置'"
      @click="toggleSidebar"
    >
      {{ sidebarExpanded ? '>' : '<' }}
    </button>

    <section class="manager-panel" :aria-hidden="!sidebarExpanded" aria-label="全局设置">
      <h2>全局设置</h2>

      <div class="setting-row">
        <div class="setting-description">
          <span>切换主题</span>
          <small>{{ theme === 'dark' ? '暗黑' : '明亮' }}</small>
        </div>
        <label class="setting-switch">
          <input
            type="checkbox"
            :checked="theme === 'dark'"
            aria-label="切换暗黑主题"
            @change="updateTheme"
          />
          <span class="switch-track" aria-hidden="true"></span>
        </label>
      </div>

      <div class="setting-row">
        <div class="setting-description">
          <span>切换降雪</span>
          <small>{{ snowfallEnabled ? '开启' : '关闭' }}</small>
        </div>
        <label class="setting-switch">
          <input
            type="checkbox"
            :checked="snowfallEnabled"
            aria-label="切换降雪"
            @change="updateSnowfall"
          />
          <span class="switch-track" aria-hidden="true"></span>
        </label>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.site-manager {
  position: fixed;
  z-index: 9880;
  right: 0;
  bottom: clamp(24px, 20vh, 180px);
  width: 38px;
  height: 200px;
  overflow: hidden;
  border: 0;
  background: transparent;
  color: var(--manager-text);
  transition:
    width 0.28s ease,
    border-radius 0.28s ease,
    border-color 0.25s ease,
    background-color 0.25s ease,
    color 0.25s ease;
}

.site-manager.dark {
  --manager-surface: rgb(28 34 45 / 92%);
  --manager-text: #f2f4f7;
  --manager-muted: #aab3c2;
  --manager-border: rgb(255 255 255 / 16%);
  --manager-button: rgb(255 255 255 / 10%);
}

.site-manager.light {
  --manager-surface: rgb(255 255 255 / 92%);
  --manager-text: #1d2735;
  --manager-muted: #667085;
  --manager-border: rgb(29 39 53 / 16%);
  --manager-button: rgb(29 39 53 / 9%);
}

.site-manager:not(.expanded) {
  width: 42px;
  border-radius: 28px 0 0 28px;
}

.site-manager.expanded {
  width: min(300px, calc(100vw - 16px));
  border: 1px solid var(--manager-border);
  border-right: 0;
  border-radius: 16px 0 0 16px;
  background: var(--manager-surface);
  box-shadow: 0 8px 28px rgb(0 0 0 / 18%);
  backdrop-filter: blur(14px);
}

.manager-toggle {
  position: absolute;
  top: 50%;
  right: 0;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 38px;
  height: 50px;
  padding: 0;
  transform: translateY(-50%);
  border: 0;
  border-radius: 28px 0 0 28px;
  background: var(--manager-surface);
  color: var(--manager-text);
  cursor: pointer;
  font-size: 22px;
  line-height: 1;
  transition:
    top 0.28s ease,
    right 0.28s ease,
    width 0.28s ease,
    height 0.28s ease,
    transform 0.28s ease,
    color 0.25s ease,
    background-color 0.25s ease;
}

@media (hover: hover) {
  .manager-toggle:hover {
    background-color: var(--manager-button);
  }

  .site-manager:not(.expanded) .manager-toggle:hover {
    transform: translate(-2px, -50%);
  }

  .expanded .manager-toggle:hover {
    transform: scale(1.08);
    filter: brightness(1.12);
  }

  .setting-row:hover {
    background: var(--manager-button);
  }

  .setting-switch:hover .switch-track {
    filter: brightness(1.08);
  }
}

.site-manager:not(.expanded) .manager-toggle:active {
  transform: translate(-1px, -50%) scale(0.94);
}

.expanded .manager-toggle:active {
  transform: scale(0.92);
}

.setting-row {
  border-radius: 8px;
  transition:
    background-color 0.18s ease,
    padding 0.18s ease;
}

.setting-switch:active .switch-track {
  transform: scale(1.06);
}

.expanded .manager-toggle {
  top: 12px;
  right: 12px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  transform: none;
  background: var(--manager-button);
  font-size: 18px;
}

.manager-panel {
  position: absolute;
  inset: 0;
  padding: 18px 58px 14px 18px;
  transform: translateX(8px);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity 0.18s ease,
    transform 0.18s ease,
    visibility 0s linear 0.28s;
}

.expanded .manager-panel {
  transform: none;
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition:
    opacity 0.2s ease 0.08s,
    transform 0.2s ease 0.08s,
    visibility 0s;
}

.manager-panel h2 {
  margin: 0 32px 10px 0;
  color: var(--manager-text);
  font-size: 17px;
  font-weight: 600;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 0;
  border-top: 1px solid var(--manager-border);
}

.setting-description {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 14px;
}

.setting-description small {
  color: var(--manager-muted);
  font-size: 12px;
}

.setting-switch {
  position: relative;
  display: inline-flex;
  flex: 0 0 auto;
  cursor: pointer;
}

.setting-switch input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.switch-track {
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: 999px;
  background: #98a1af;
  transition:
    background 0.2s,
    transform 0.15s ease,
    filter 0.15s ease;
}

.switch-track::after {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  content: '';
  transition: transform 0.2s;
}

.setting-switch input:checked + .switch-track {
  background: #13a876;
}

.setting-switch input:checked + .switch-track::after {
  transform: translateX(18px);
}

.setting-switch input:focus-visible + .switch-track,
.manager-toggle:focus-visible {
  outline: 2px solid #13a876;
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .site-manager,
  .manager-toggle,
  .manager-panel,
  .setting-row,
  .switch-track {
    transition-duration: 0.01ms;
  }
}
</style>
