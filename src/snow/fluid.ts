// src/snow/fluid.ts
// 18×32 Stable Fluids 风场：平流 → 涡量约束 → 扩散 → 散度 → 压力泊松 → 投影。
// 鼠标移动注入速度；风场速度采样用于粒子扰动。

import { GRID_COLS, GRID_ROWS, GRID_CELL_COUNT } from './constants'
import { lerp, clamp } from './utils'

export interface FluidSample {
  x: number
  y: number
}

export class FluidField {
  // 速度场（网格单位/秒）
  private velX = new Float32Array(GRID_CELL_COUNT)
  private velY = new Float32Array(GRID_CELL_COUNT)
  // 平流/扩散用的临时缓冲
  private velXTmp = new Float32Array(GRID_CELL_COUNT)
  private velYTmp = new Float32Array(GRID_CELL_COUNT)
  // 涡量 / 散度 / 压力
  private vorticity = new Float32Array(GRID_CELL_COUNT)
  private divergence = new Float32Array(GRID_CELL_COUNT)
  private pressure = new Float32Array(GRID_CELL_COUNT)
  private pressureTmp = new Float32Array(GRID_CELL_COUNT)
  // 相邻格索引（边界自环）
  private readonly leftIdx = new Int32Array(GRID_CELL_COUNT)
  private readonly rightIdx = new Int32Array(GRID_CELL_COUNT)
  private readonly upIdx = new Int32Array(GRID_CELL_COUNT)
  private readonly downIdx = new Int32Array(GRID_CELL_COUNT)

  private active = false
  private readonly sampleResult: FluidSample = { x: 0, y: 0 }

  constructor(
    private readonly getWidth: () => number,
    private readonly getHeight: () => number,
  ) {
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const idx = GRID_COLS * row + col
        this.leftIdx[idx] = col > 0 ? idx - 1 : idx
        this.rightIdx[idx] = col < GRID_COLS - 1 ? idx + 1 : idx
        this.upIdx[idx] = row > 0 ? idx - GRID_COLS : idx
        this.downIdx[idx] = row < GRID_ROWS - 1 ? idx + GRID_COLS : idx
      }
    }
  }

  /** 风场是否活跃（有速度）。不活跃时粒子不受风场影响。 */
  get isActive(): boolean {
    return this.active
  }

  /** 双线性采样（输入为网格坐标，输出为网格单位值）。 */
  private sampleGrid(grid: Float32Array, x: number, y: number): number {
    const cx = clamp(x, 0, GRID_COLS - 1.001)
    const cy = clamp(y, 0, GRID_ROWS - 1.001)
    const x0 = Math.floor(cx)
    const y0 = Math.floor(cy)
    const fx = cx - x0
    const fy = cy - y0
    const idx = GRID_COLS * y0 + x0
    return lerp(
      lerp(grid[idx], grid[idx + 1], fx),
      lerp(grid[idx + GRID_COLS], grid[idx + GRID_COLS + 1], fx),
      fy,
    )
  }

  /**
   * 在像素坐标 (px, py) 处采样风速（返回像素单位/秒）。
   * 不活跃时返回 {0,0}。结果对象会被复用，不要持有引用。
   */
  sampleAt(px: number, py: number): FluidSample {
    if (!this.active) {
      this.sampleResult.x = 0
      this.sampleResult.y = 0
      return this.sampleResult
    }
    const w = this.getWidth()
    const h = this.getHeight()
    // 网格点采样需要 -0.5 偏移（网格点代表格子中心）
    const gx = (px / w) * GRID_COLS - 0.5
    const gy = (py / h) * GRID_ROWS - 0.5
    this.sampleResult.x = this.sampleGrid(this.velX, gx, gy) * (w / GRID_COLS)
    this.sampleResult.y = this.sampleGrid(this.velY, gx, gy) * (h / GRID_ROWS)
    return this.sampleResult
  }

  /**
   * 在像素坐标 (cx, cy) 注入速度（像素单位/秒）。
   * 以 90px 半径做高斯衰减，权重峰值 0.6。
   */
  injectAt(cx: number, cy: number, vx: number, vy: number): void {
    const w = this.getWidth()
    const h = this.getHeight()
    const cellW = w / GRID_COLS
    const cellH = h / GRID_ROWS
    const minCol = Math.max(0, Math.floor((cx - 90) / cellW))
    const maxCol = Math.min(GRID_COLS - 1, Math.floor((cx + 90) / cellW))
    const minRow = Math.max(0, Math.floor((cy - 90) / cellH))
    const maxRow = Math.min(GRID_ROWS - 1, Math.floor((cy + 90) / cellH))
    // 像素速度 → 网格速度
    const gvx = vx / cellW
    const gvy = vy / cellH
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const dx = (col + 0.5) * cellW - cx
        const dy = (row + 0.5) * cellH - cy
        const weight = 0.6 * Math.exp(-(dx * dx + dy * dy) / 3200)
        const idx = GRID_COLS * row + col
        this.velX[idx] += (gvx - this.velX[idx]) * weight
        this.velY[idx] += (gvy - this.velY[idx]) * weight
      }
    }
    this.active = true
  }

  /** 单步模拟。dt 单位秒。 */
  step(dt: number): void {
    if (!this.active || dt <= 0) return

    let { velX, velY, velXTmp, velYTmp } = this
    const { vorticity, divergence, pressure, pressureTmp } = this
    const left = this.leftIdx
    const right = this.rightIdx
    const up = this.upIdx
    const down = this.downIdx

    // 1) 半拉格朗日平流
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const idx = GRID_COLS * row + col
        const srcX = col - velX[idx] * dt
        const srcY = row - velY[idx] * dt
        velXTmp[idx] = this.sampleGrid(velX, srcX, srcY)
        velYTmp[idx] = this.sampleGrid(velY, srcX, srcY)
      }
    }
    ;[velX, velXTmp] = [velXTmp, velX]
    ;[velY, velYTmp] = [velYTmp, velY]

    // 2) 涡量约束（vorticity confinement）
    for (let i = 0; i < GRID_CELL_COUNT; i++) {
      vorticity[i] = 0.5 * (velY[right[i]] - velY[left[i]] - (velX[down[i]] - velX[up[i]]))
    }
    for (let i = 0; i < GRID_CELL_COUNT; i++) {
      const nx = 0.5 * (Math.abs(vorticity[right[i]]) - Math.abs(vorticity[left[i]]))
      const ny = 0.5 * (Math.abs(vorticity[down[i]]) - Math.abs(vorticity[up[i]]))
      const mag = Math.hypot(nx, ny) + 1e-5
      const w = vorticity[i]
      velX[i] += (ny / mag) * w * 2.2 * dt
      velY[i] -= (nx / mag) * w * 2.2 * dt
    }

    // 3) 扩散（一步 Jacobi）
    const diffuse = Math.min(1, 1.5 * dt)
    for (let i = 0; i < GRID_CELL_COUNT; i++) {
      velXTmp[i] =
        velX[i] +
        ((velX[left[i]] + velX[right[i]] + velX[up[i]] + velX[down[i]]) / 4 - velX[i]) * diffuse
      velYTmp[i] =
        velY[i] +
        ((velY[left[i]] + velY[right[i]] + velY[up[i]] + velY[down[i]]) / 4 - velY[i]) * diffuse
    }
    ;[velX, velXTmp] = [velXTmp, velX]
    ;[velY, velYTmp] = [velYTmp, velY]

    // 4) 散度
    for (let i = 0; i < GRID_CELL_COUNT; i++) {
      divergence[i] = 0.5 * (velX[right[i]] - velX[left[i]] + (velY[down[i]] - velY[up[i]]))
    }

    // 5) 压力泊松（12 次 Jacobi）
    pressure.fill(0)
    for (let iter = 0; iter < 12; iter++) {
      for (let i = 0; i < GRID_CELL_COUNT; i++) {
        pressureTmp[i] =
          (pressure[left[i]] +
            pressure[right[i]] +
            pressure[up[i]] +
            pressure[down[i]] -
            divergence[i]) /
          4
      }
      pressure.set(pressureTmp)
    }

    // 6) 投影（去除散度）+ 阻尼
    const damping = Math.exp(-dt / 1.4)
    const cellW = this.getWidth() / GRID_COLS
    const cellH = this.getHeight() / GRID_ROWS
    let maxVel = 0
    for (let i = 0; i < GRID_CELL_COUNT; i++) {
      velX[i] = (velX[i] - 0.5 * (pressure[right[i]] - pressure[left[i]])) * damping
      velY[i] = (velY[i] - 0.5 * (pressure[down[i]] - pressure[up[i]])) * damping
      maxVel = Math.max(maxVel, Math.abs(velX[i]) * cellW + Math.abs(velY[i]) * cellH)
    }
    if (maxVel < 1) {
      velX.fill(0)
      velY.fill(0)
      this.active = false
    }

    // 写回
    this.velX = velX
    this.velXTmp = velXTmp
    this.velY = velY
    this.velYTmp = velYTmp
  }
}
