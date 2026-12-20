# Snowfall 效果模块

> **版权声明**
>
> 本目录下的雪景效果（引擎算法、渲染管线、风场/积雪/吹雪机制）**版权归 LeetCode 所有**。
>
> 代码提取自 LeetCode 网站的前端生产产物，仅供**个人学习、研究与个人主页非商业展示**使用。请勿用于商业用途，请勿再分发。若需商用，请自行联系 LeetCode 获取授权。
>
> `Copyright (c) LeetCode. All rights reserved.`

---

## 简介

一个纯前端 Canvas 雪景效果，包含：

- **四层粒子**（bokeh / far / mid / near），按黄金比例散列分配
- **鼠标风场**：18×32 Stable Fluids 网格，指针移动注入速度，雪花受风扰动
- **积雪堆积**：把 DOM 元素烘焙成轮廓，雪花落上去累积，横向 Jacobi 松弛塌陷
- **鼠标吹雪**：指针划过积雪，被削掉的体积转化为额外雪花粒子反向抛出
- **性能自动降级**：基于帧时间中位数，三档降级，低端机退到静态帧
- **可访问性**：尊重 `prefers-reduced-motion`，全 canvas `aria-hidden`
- **零框架依赖**：引擎是纯 TS，胶水层是 Vue 3 composable

---

## 文件结构

```text
src/snow/
├── types.ts             # 公共 API 类型（SnowfallOptions / SnowfallInstance / SnowfallStats）
├── constants.ts         # 默认配置、粒子分层、调色板、降级档位
├── utils.ts             # lerp / clamp / median / matchesUp / canvas 工厂 / 视口工具
├── fluid.ts             # FluidField — 18×32 风场
├── image-cache.ts       # ImageCache — 图片可读性 / objectFit 绘制 / SVG 序列化缓存
├── surface-baking.ts    # bakeSurface — ImageData → 表面点（纯函数）
├── surface-manager.ts   # SurfaceManager — 表面发现 / 烘焙调度 / 落雪 / 堆积 / 吹雪 / 绘制
├── renderer.ts          # CanvasRenderer — 三张 canvas + sprite 缓存 + 三类绘制
├── engine.ts            # createSnowfall — 主入口
├── useSnowfall.ts       # Vue 3 组合式函数
├── GlobalSnowfall.vue   # 0 模板声明式入口
└── SnowfallDemo.vue     # 测试 demo
```

---

## 架构

### 数据流

```text
createSnowfall(container, options)
  ├─ CanvasRenderer      三张 canvas（光晕/主层/堆积）+ sprite 缓存 + 绘制
  ├─ SurfaceManager      surface 发现 / 烘焙调度 / 落雪 / 积雪松弛 / 吹雪 / 绘制
  │   ├─ ImageCache      图片可读性 / objectFit / SVG 序列化
  │   └─ bakeSurface()   ImageData → 表面点（纯函数）
  ├─ FluidField          18×32 风场，鼠标注入
  └─ animationLoop (rAF)
       ├─ surfaceManager.sync(now)          每 500ms 重扫 DOM
       ├─ simulateStep(dt)                  粒子积分 + tryLand + relax
       ├─ renderer.drawMainLayer(...)       主层粒子
       ├─ renderer.drawBokeh(...)           光晕（每 100ms）
       └─ surfaceManager.draw(accumCtx)     堆积层（每 66ms 或脏时）
```

### 三张 canvas

| canvas | 分辨率 | 职责 | 刷新频率 |
| --- | --- | --- | --- |
| 光晕 `bokehCanvas` | `0.1×` 视口 | 三个漂移径向渐变团 + `filter:blur(14px)` | 100ms |
| 主层 `mainCanvas` | `视口 × DPR`（上限 `dprCap`） | 所有雪花粒子 | 每帧 |
| 堆积层 `accumCanvas` | `视口 × min(DPR,2)` | 表面上积雪竖条 | 66ms 或脏时 |

### 风场（`FluidField`）

18×32 网格，单步执行：

1. 半拉格朗日平流（双线性采样）
2. 涡量约束（vorticity confinement）
3. 扩散（一步 Jacobi）
4. 散度计算
5. 压力泊松（12 次 Jacobi 迭代）
6. 投影（去除散度）+ 阻尼 `exp(-dt/1.4)`

鼠标注入：以指针为中心 90px 半径做高斯权重 `0.6 * exp(-d²/3200)`，把 `0.5 × 指针速度` 混进网格。

粒子受风影响：`windSample = fluid.sampleAt(x, y)`，叠加到目标速度上。

### 积雪（`SurfaceManager`）

1. **发现表面**：`querySelectorAll(options.surfaces)`，最多 200 个，`IntersectionObserver` + `checkVisibility` + `elementFromPoint` 三重过滤
2. **烘焙轮廓**：把元素渲染到 offscreen canvas，支持普通 div（含圆角裁剪）/ 文本（逐字符 Range 测量）/ SVG（序列化为 data URL）/ IMG（含 `objectFit` / `objectPosition`），以及 `[data-snow-block]` 遮挡物
3. **提取表面点**：扫描 alpha，每列找第一个 `alpha > 127` 且上方 10px 连续透明的像素，作为表面点 `(lx, ly)`
4. **邻接链**：相邻列点按 y 最接近配对成 `nbL / nbR` 链，链长决定容量 `cap` 和初始高度 `h`
5. **落雪判定 `tryLand`**：雪花本帧从 `yOld` 到 `yNew`，若表面点 `surfaceY = s.y + ly - h` 夹在两者之间则粘住（`Math.random() > stick` 则弹开），并按高斯核把 `accumRate` 的体积加到该点及左右邻接点
6. **松弛 `relax`**：一步横向 Jacobi 平滑（`h + rate * (hL + hR - 2h)`），让雪堆自然塌陷
7. **绘制**：每列画 1.1px 宽竖条，两层填充——暗色底 `#d6e3f6`（带 `shadowBlur`）+ 顶部亮色 `#f7faff`（高度截断 1.3px 模拟高光）

### 吹雪（`brush`）

指针路径做成胶囊体，把覆盖到的雪高度削掉，返回被削掉的体积 `{x, y, vol}`；`engine.ts` 把这些体积转成新雪花粒子放到额外槽位 `maxFlakes..maxFlakes+400`，初速度沿指针反方向 + 向上抛出。

---

## 快速开始

### 方式 A：应用级管理（本项目）

```vue
<!-- App.vue -->
<script setup lang="ts">
import AppManager from "./components/AppManager.vue";
</script>

<template>
  <RouterView />
  <AppManager />
</template>
```

`AppManager` 位于路由出口之外，负责共享主题、降雪和侧栏状态，因此切换路由时不会销毁再创建全局雪景。默认雪季配置在 `src/composables/useAppManager.ts` 的 `SNOWFALL_ACTIVE_PERIODS` 中（当前为 12 月 1 日至 1 月 7 日）；`localStorage` 中的 `snowfall:enabled` 设置优先于季节默认值。

### 方式 B：composable

```vue
<script setup lang="ts">
import { usePreferredDark } from "@vueuse/core";
import { useSnowfall } from "@/snow/useSnowfall";

const prefersDark = usePreferredDark();
const { stats, enabled, toggle } = useSnowfall({
  theme: prefersDark,
  options: { density: 5, dprCap: 1.5 },
});
</script>
```

### 方式 C：直接用引擎

```ts
import { createSnowfall } from "@/snow/engine";

const snow = createSnowfall(document.body, {
  fixed: true,
  palette: "off",
  density: 5,
  dprCap: 1.5,
});
```

### 在元素上标记积雪面

```html
<!-- 默认积雪面：圆角 div -->
<div data-snow-surface="box">...</div>

<!-- 文本：逐字符烘焙轮廓 -->
<h1 data-snow-surface="text">Big Title</h1>

<!-- SVG -->
<svg data-snow-surface="svg">...</svg>

<!-- 图片 -->
<img data-snow-surface="images" src="..." />

<!-- 遮挡：雪不落在这里 -->
<div data-snow-block>...</div>

<!-- 排除：整块不参与 -->
<div data-snow-off>...</div>
```

---

## 配置项（`SnowfallOptions`）

所有字段可选。`set()` 可热更新。

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `density` | `number` | `16` | 粒子密度：每 10000px² 多少粒子 |
| `maxFlakes` | `number` | `2000` | 主粒子总数上限 |
| `speed` | `number` | `1` | 下落速度倍率 |
| `wind` | `number` | `18` | 基础风力（px/s） |
| `size` | `number` | `1` | 尺寸倍率 |
| `bokeh` | `boolean` | `true` | 是否启用 bokeh 层（大而虚的近景粒子） |
| `accumulate` | `boolean` | `true` | 是否启用积雪 |
| `accumRate` | `number` | `1` | 积雪速率 |
| `maxDepth` | `number` | `7` | 最大积雪厚度（px） |
| `stick` | `number` | `0.5` | 落雪粘附概率 0–1 |
| `interactive` | `boolean` | `true` | 鼠标交互（风场 + 吹雪） |
| `palette` | `"winter" \| "leetcode" \| "ai" \| "off"` | `"winter"` | 背景光晕调色板，`off` 关闭 |
| `fpsCap` | `number` | `60` | 帧率上限 |
| `dprCap` | `number` | `2` | DPR 上限 |
| `autoQuality` | `boolean` | `true` | 自动降级 |
| `forceReducedMotion` | `boolean` | `false` | 强制静态帧 |
| `fixed` | `boolean` | `false` | 挂到 fixed 层（相对视口） |
| `zIndex` | `number` | `9990` | fixed 模式的 z-index |
| `opacity` | `number` | `1` | 整体透明度 |
| `fadeBottom` | `number \| null` | `null` | 底部淡出比例，null 自动 |
| `surfaces` | `string` | `"[data-snow-surface]"` | 积雪表面选择器 |
| `textSurfaces` | `string` | `'[data-snow-surface="text"]'` | 文本表面选择器 |
| `blockers` | `string` | `"[data-snow-block]"` | 遮挡元素选择器 |
| `exclude` | `string` | `"[data-snow-off]"` | 排除区域选择器 |
| `flakeRgb` | `string` | `"238,244,255"` | 雪花 RGB 通道（`"r,g,b"`） |
| `textMinSize` | `number` | `20` | 文本表面最小字号（px） |

### `set()` 的热更新行为

| 变更字段 | 行为 |
| --- | --- |
| `palette` | 下次 `drawBokeh` 自动用新调色板 |
| `bokeh` | 重新分配粒子分层 + 重生全部粒子 |
| `size` | 按比例缩放现有粒子半径 |
| `autoQuality` | 设为 `true` 时解除降级标记 |
| `maxDepth` | 重建所有 surface（重新烘焙容量） |
| `surfaces` / `textSurfaces` | 清空并重扫（重置积雪） |
| `textMinSize` | 重建所有 surface |
| `flakeRgb` | 重建 sprite 缓存（不重建粒子） |
| 其他 | 只更新 options，不触发重建 |

---

## 公开 API（`SnowfallInstance`）

```ts
interface SnowfallInstance {
  readonly stats: SnowfallStats;
  set(options: Partial<SnowfallOptions>): void;
  simulate(seconds?: number): void;
  replay(): void;
  setEnabled(enabled: boolean): void;
  readonly enabled: boolean;
  rebuildSurfaces(): void;
  readonly options: SnowfallOptions;
  clearSnow(): void;
  fillSnow(): void;
  destroy(): void;
}
```

### `stats`

```ts
interface SnowfallStats {
  state: string;     // "running" / "paused（...）" / "static（...）" / "off（...）"
  fps: number;       // 最近 500ms 窗口的 FPS
  workMs: number;    // 平均每帧工作时长（ms），EMA
  flakes: number;    // 当前粒子数（含吹起的额外粒子）
  tier: number;      // 当前降级档位 0/1/2
  landed: number;    // 累计落地次数
}
```

### 各方法语义

| 方法 | 说明 |
| --- | --- |
| `set(partial)` | 热更新选项；见上表 |
| `simulate(seconds)` | 快进模拟 N 秒（调试用，跳 rAF 直接跑 `simulateStep`） |
| `replay()` | 重置粒子并重新播放 |
| `setEnabled(false)` | 停 rAF + 隐藏 canvas（比 `destroy` 轻） |
| `rebuildSurfaces()` | 重扫 DOM 并重建积雪表面 |
| `clearSnow()` | 清空所有积雪高度 |
| `fillSnow()` | 把积雪填满到容量上限 |
| `destroy()` | 彻底销毁：移除 canvas、rAF、事件监听、观察者 |

---

## 性能与降级

### 档位

```ts
const QUALITY_TIERS = [
  { share: 1,    dpr: 2,   fps: 60 },  // tier 0
  { share: 0.6,  dpr: 1.5, fps: 30 },  // tier 1
  { share: 0.45, dpr: 1,   fps: 24 },  // tier 2
];
```

初始档位：`navigator.deviceMemory <= 4` 或 `hardwareConcurrency <= 4` → tier 1，否则 tier 0。

### 自动降级

每 2 秒统计一次窗口内的 `workMs` 和 `frameGap` 中位数：

- `median(workMs) > 0.2 × targetFrameMs` 或 `median(frameGap) > 1.6 × targetFrameMs` → 降一档
- 降到 tier 2 仍不达标 → `reducedMotionDegrade = true`，切到静态帧

### 静态帧模式

触发条件（任一）：

- `prefers-reduced-motion: reduce`
- `options.forceReducedMotion`
- `reducedMotionDegrade`（性能降级到顶）

行为：只画一帧静态雪景（`0.6 × count` 粒子），积雪直接 `fill()` 到上限，不跑 rAF。每 250ms 的 `setInterval` 重绘堆积层，`scroll` / `resize` 触发 `sync + draw`。

### 触屏降级

`matchMedia("(pointer: coarse)")` 为 true 时（在 `useSnowfall` 里注入）：

```ts
{ accumulate: false, interactive: false, dprCap: 1.5 }
```

引擎内部 `supportsFinePointer = matchMedia("(hover: hover) and (pointer: fine)")` 也限制 `pointermove` 只在精细指针设备上绑定。

### 暂停时机

- `visibilitychange` → 标签页隐藏时停 rAF
- `IntersectionObserver` → 容器离开视口时停 rAF

---

## 生命周期与事件

### 监听的事件

| 事件 | 处理 |
| --- | --- |
| `pointermove` | 注入风场 + 吹雪（仅 `supportsFinePointer` 且 `interactive`） |
| `pointerleave`（documentElement） | 指针离开窗口时重置 `inside` |
| `visibilitychange` | 标签页可见性 → 暂停/恢复 |
| `prefers-reduced-motion` change | 重启动画 |
| `scroll`（fixed 模式） | 静态模式下重绘堆积层 |
| `resize`（fixed 模式） | 重建尺寸 + 重绘 |
| `load`（capture，document） | 图片加载完成 → 该图片 surface 重新烘焙 |
| `fonts.ready` | 字体就绪 → 首次 `surfaceManager.build(0)` + 启动动画 |

### 观察者

| 观察者 | 目标 | 作用 |
| --- | --- | --- |
| `IntersectionObserver` | 每个 surface | 可见性过滤 |
| `IntersectionObserver` | 容器（非 fixed 模式） | 容器离开视口时暂停 |
| `ResizeObserver` | `documentElement`（fixed）或容器 | 尺寸变化重建 |
| `MutationObserver` | `document.body`（`childList/subtree/attributes`，`attributeFilter: class/style/hidden/open/data-state`） | DOM 变化时 `surfaceManager.invalidate()` |

### `destroy()` 清理清单

- `cancelAnimationFrame`
- `surfaceManager.dispose()`（断开 `IntersectionObserver`、解绑图片 `load`、清 SVG 缓存）
- 断开 `containerVisibilityObserver` / `resizeObserver` / `mutationObserver`
- `clearTimeout` / `clearInterval`
- 移除 `visibilitychange` / `prefers-reduced-motion change` / `pointermove` / `scroll` / `resize` / `pointerleave` 监听
- 移除 wrapper div 和堆积层 canvas

---

## Surface 标记参考

| 属性 | 值 | 行为 |
| --- | --- | --- |
| `data-snow-surface` | 无 / `box` | 普通圆角 div，烘焙 alpha 轮廓 |
| `data-snow-surface` | `text` | 逐字符 Range 测量，`textMinSize` 以下跳过 |
| `data-snow-surface` | `svg` | SVG 序列化为 data URL → `Image` → `drawImage` |
| `data-snow-surface` | `images` | IMG，走 `objectFit` / `objectPosition` 绘制 |
| `data-snow-block` | — | 遮挡元素，烘焙时画进轮廓但不积雪 |
| `data-snow-off` | — | 排除区域，整块不参与表面发现 |

### `text` surface 的注意事项

- 只处理 `parseFloat(fontSize) >= textMinSize` 的文本节点
- 逐字符用 `Range.getBoundingClientRect()` 定位，字体未就绪时轮廓会错——所以引擎等 `document.fonts.ready` 才首次 `build`
- `letterSpacing` 只在 `ctx.letterSpacing` 存在时生效（较新浏览器）

### `svg` surface 的注意事项

- 序列化后走 `data:image/svg+xml` URL，异步加载
- 加载完成前 surface 的 `n` 为 0，不积雪；加载完成后回调 `waiting` 集合里的 surface 设 `built = false`，下帧重新烘焙
- 同一序列化字符串的 SVG 会复用缓存（`ImageCache.svgCache`）

### `images` / `IMG` 的可读性

- 跨域图片如果未设置 `crossOrigin` 且服务器未给 CORS 头，`getImageData` 会 taint canvas，`isReadable()` 返回 `false`
- 不可读时退化为 `fillRect`（把整个 rect 当实心表面，不是好效果但不会报错）

---

## 常见问题

### Q: 为什么 `engine.ts` 里有一堆 `// eslint-disable-next-line`？

A: 有些接口是给外部调试/未来扩展留的预留接口（如 `FluidField.isActive`），当前代码路径没调用。行内 disable 比全局关规则更精确。

### Q: 为什么 `surfaces` 最多 200 个？

A: 引擎里硬编码 `.slice(0, 200)`。个人主页通常远低于这个数；如果列表页元素多，需要自己调选择器收窄范围。

### Q: 为什么首次出现会延迟几百毫秒？

A: 引擎等 `document.fonts.ready`（`text` surface 需要字体信息烘焙轮廓）。自定义字体加载慢时延迟更长，属正常。

### Q: `fixed: true` 的 z-index 是 9990，会盖住我的弹窗吗？

A: `pointer-events: none` 保证不挡点击；视觉层级上如果弹窗 z-index 低于 9990 会被雪盖住。把弹窗 z-index 提到 9991+ 即可，或者调 `options.zIndex`。

### Q: 为什么 `set({ flakeRgb })` 后粒子颜色变了，位置没变？

A: `set` 里 `flakeRgb` 变化触发 `resize()` → `buildSprites()` 重建 sprite 缓存（因为 sprite 是预烘焙的渐变圆），但粒子位置数组不变，所以视觉上"变色不跳位"。

### Q: `simulate()` 为什么跳 rAF？

A: 调试用，直接跑 `30 × seconds` 次 `simulateStep(1/30)`，不等真实时间。用于测试落雪/堆积，不适合生产。

### Q: 触屏上为什么没鼠标吹雪？

A: `useSnowfall` 在 `pointer: coarse` 设备上注入 `{ accumulate: false, interactive: false }`；引擎内部 `supportsFinePointer` 也限制 `pointermove` 只绑精细指针设备。

### Q: 怎么完全关闭？

A: 三层兜底，任一生效即关：

1. `?snow=off` URL 参数
2. `localStorage.setItem("snowfall:enabled", "0")`
3. `<GlobalSnowfall :disabled="true" />` 或 `useSnowfall({ enabled: ref(false) })`

关掉后 `useSnowfall` 不会 `import("./engine")`，引擎 chunk 完全不下载。

---

## 源码与版权

| 项 | 值 |
| --- | --- |
| 原始来源 | LeetCode 网站前端生产产物 |
| 版权 | LeetCode |
| 用途 | 个人学习 / 非商业个人主页展示 |
| 重构 | 压缩产物 → 可读 TS 模块（符号重命名 + 文件拆分 + 类型化） |
| 行为 | 与原版一致（风场 / 堆积 / 吹雪 / 降级逻辑未改） |

> 如需商用，请自行联系 LeetCode 获取授权。本仓库的 TS 重构版本不改变原始版权归属。

---

## 致谢

- LeetCode 前端团队 — 原始效果与引擎实现
- `Stable Fluids`（Jos Stam）— 风场算法基础
