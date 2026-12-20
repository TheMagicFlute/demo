<!-- src/snow/SnowfallDemo.vue -->
<script setup lang="ts">
import { ref } from "vue";
import { useAppManager } from "../composables/useAppManager";

const {
  theme,
  snowfallEnabled,
  snowfallStats,
  toggleTheme,
  toggleSnowfall,
  rebuildSnowfall,
} = useAppManager();
const showStats = ref(true);
</script>

<template>
  <div class="demo-page" :class="theme">
    <header class="demo-header">
      <h1 data-snow-surface="text">Snowfall Demo</h1>
      <p data-snow-surface="text">移动鼠标 = 吹风；鼠标划过积雪 = 吹起雪粒。</p>
    </header>

    <main class="demo-main">
      <!-- 普通卡片：默认 data-snow-surface -->
      <div class="card" data-snow-surface="box">
        <h2>Card with snow on top</h2>
        <p>这是一个会积雪的卡片。雪花落在顶部边缘会堆积。</p>
      </div>

      <!-- 文本表面：逐字烘焙轮廓 -->
      <h2 class="big-title" data-snow-surface="text">Big Title (Text Surface)</h2>

      <!-- 遮挡元素：不积雪 -->
      <div class="blocked" data-snow-block>
        <p>这个区域被标记为 blocker，雪不会落在这里。</p>
      </div>

      <!-- 排除区域：整块不参与 -->
      <div data-snow-off class="excluded">
        <p>这块区域被排除，完全不受雪影响。</p>
      </div>

      <!-- 图片表面 -->
      <img src="https://picsum.photos/320/180" alt="snow image" data-snow-surface="images" class="snow-img" />
      <img src="https://www.loliapi.com/acg/pp" alt="snow image" data-snow-surface="images" class="snow-img" />

    </main>

    <aside class="demo-controls">
      <button @click="toggleSnowfall">
        {{ snowfallEnabled ? "关闭雪" : "开启雪" }}
      </button>
      <button @click="toggleTheme">
        主题：{{ theme }}
      </button>
      <button @click="rebuildSnowfall">重建表面</button>
      <button @click="showStats = !showStats">统计：{{ showStats ? "开" : "关" }}</button>

      <pre v-if="showStats && snowfallStats" class="stats">{{
        JSON.stringify(snowfallStats, null, 2)
      }}</pre>
    </aside>
  </div>
</template>

<style scoped>
.demo-page {
  min-height: 100vh;
  padding: 48px 24px;
  font-family: system-ui, sans-serif;
  transition: background 0.3s;
  background: var(--color-background);
  color: var(--color-text);
}

.demo-header h1 {
  font-size: 42px;
  margin: 0 0 8px;
}

.demo-main {
  width: min(100%, 720px);
  margin-top: 40px;
  margin-inline: auto;
  padding: 28px;
  display: flex;
  flex-direction: column;
  gap: 32px;
  border: 1px solid rgb(255 255 255 / 72%);
  border-radius: 8px;
  background: rgb(255 255 255 / 30%);
  color: #233044;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.card {
  padding: 24px;
  border-radius: 14px;
  background: #1d2533;
  color: #e6edf6;
  border: 1px solid #2c3a52;
}

.big-title {
  font-size: 36px;
  margin: 0;
}

.blocked {
  padding: 24px;
  border-radius: 10px;
  background: #2a1d2a;
  color: #f0c8f0;
}

.excluded {
  padding: 24px;
  border-radius: 10px;
  border: 1px dashed #445;
}

.snow-img {
  border-radius: 10px;
  width: 320px;
  height: 180px;
  object-fit: cover;
}

.demo-controls {
  position: fixed;
  left: 16px;
  bottom: 16px;
  right: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 10000;
  background: rgba(15, 20, 30, 0.85);
  padding: 12px;
  border-radius: 10px;
  backdrop-filter: blur(8px);
  font-size: 13px;
}

.demo-controls button {
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid #334;
  background: #1d2533;
  color: #dde;
  cursor: pointer;
  transition:
    transform 0.16s ease,
    background-color 0.18s ease,
    box-shadow 0.18s ease;
}

@media (hover: hover) {
  .demo-controls button:hover {
    transform: translateY(-2px);
    background: #29364a;
    box-shadow: 0 4px 12px rgb(0 0 0 / 24%);
  }
}

.demo-controls button:active {
  transform: translateY(0) scale(0.96);
  box-shadow: none;
}

.stats {
  max-width: 260px;
  font-size: 11px;
  line-height: 1.4;
  margin: 0;
  color: #9cf;
  white-space: pre-wrap;
  word-break: break-all;
}

@media (max-width: 600px) {
  .demo-page {
    padding: 56px 16px 24px;
  }

  .demo-main {
    padding: 20px;
    gap: 24px;
  }

  .snow-img {
    max-width: 100%;
    height: auto;
  }
}
</style>
