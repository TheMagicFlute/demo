<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink } from 'vue-router'

interface RandomResult {
  id: number
  generatedAt: string
  lowerBound: number
  upperBound: number
  unique: boolean
  numbers: number[]
}

const maxCount = 100
const lowerBound = ref<number | ''>(1)
const upperBound = ref<number | ''>(45)
const count = ref<number | ''>(1)
const unique = ref(true)
const errorMessage = ref('')
const history = ref<RandomResult[]>([])
let nextResultId = 0

function randomBelow(limit: number): number {
  return Math.min(limit - 1, Math.floor(Math.random() * limit))
}

function generateNumbers(): void {
  errorMessage.value = ''

  if (lowerBound.value === '' || upperBound.value === '' || count.value === '') {
    errorMessage.value = '请填写所有输入项。'
    return
  }

  const lower = Number(lowerBound.value)
  const upper = Number(upperBound.value)
  const amount = Number(count.value)

  if (!Number.isSafeInteger(lower) || !Number.isSafeInteger(upper)) {
    errorMessage.value = '上下界必须是有效的整数。'
    return
  }

  if (lower > upper) {
    errorMessage.value = '下界不能大于上界。'
    return
  }

  if (!Number.isSafeInteger(amount) || amount < 1 || amount > maxCount) {
    errorMessage.value = `生成数量必须在 1 到 ${maxCount} 之间。`
    return
  }

  const rangeSize = upper - lower + 1
  if (!Number.isSafeInteger(rangeSize) || rangeSize < 1) {
    errorMessage.value = '范围过大，请缩小上下界。'
    return
  }

  if (unique.value && amount > rangeSize) {
    errorMessage.value = '开启去重时，生成数量不能超过可用数字的数量。'
    return
  }

  const generated: number[] = []

  if (unique.value) {
    const swaps = new Map<number, number>()
    for (let index = 0; index < amount; index += 1) {
      const remaining = rangeSize - index
      const selectedIndex = index + randomBelow(remaining)
      const selectedValue = swaps.get(selectedIndex) ?? selectedIndex
      const replacementValue = swaps.get(index) ?? index
      swaps.set(selectedIndex, replacementValue)
      generated.push(lower + selectedValue)
    }
  } else {
    for (let index = 0; index < amount; index += 1) {
      generated.push(lower + randomBelow(rangeSize))
    }
  }

  history.value.unshift({
    id: nextResultId++,
    generatedAt: new Date().toLocaleString(),
    lowerBound: lower,
    upperBound: upper,
    unique: unique.value,
    numbers: generated.sort((a, b) => a - b),
  })
}
</script>

<template>
  <main class="random-page">
    <RouterLink class="back-link" to="/">返回主页</RouterLink>

    <div class="page-content">
      <section class="generator-card" data-snow-surface="box" aria-labelledby="page-title">
        <h1 id="page-title">随机数生成器</h1>

        <form class="generator-form" @submit.prevent="generateNumbers">
          <div class="random-expression">
            <span>在</span>
            <div class="range-inputs">
              <span>[</span>
              <input
                v-model="lowerBound"
                class="expression-input"
                type="number"
                step="1"
                inputmode="numeric"
                aria-label="范围下界 l"
              />
              <span>,</span>
              <input
                v-model="upperBound"
                class="expression-input"
                type="number"
                step="1"
                inputmode="numeric"
                aria-label="范围上界 r"
              />
              <span>]</span>
            </div>
            <span>中随机</span>
            <input
              v-model="count"
              class="expression-input count-input"
              type="number"
              min="1"
              :max="maxCount"
              step="1"
              inputmode="numeric"
              aria-label="随机数量 k"
            />
            <span>个</span>
          </div>

          <label class="unique-option">
            <span>去重</span>
            <input v-model="unique" type="checkbox" aria-label="去重开关" />
            <span class="toggle-track" aria-hidden="true"></span>
          </label>

          <p v-if="errorMessage" class="error-message" role="alert">{{ errorMessage }}</p>
          <button class="generate-button" type="submit">生成</button>
        </form>
      </section>

      <section v-if="history.length" class="result-history" aria-label="随机结果记录">
        <article
          v-for="record in history"
          :key="record.id"
          class="history-card"
          data-snow-surface="box"
        >
          <p class="generated-time">生成时间：{{ record.generatedAt }}</p>
          <p class="result-details">
            在 [{{ record.lowerBound }}, {{ record.upperBound }}] 中随机 {{ record.numbers.length }} 个
            去重：{{ record.unique ? '开启' : '关闭' }}
          </p>
          <pre class="result-code"><code>[{{ record.numbers.join(', ') }}]</code></pre>
        </article>
      </section>
    </div>
  </main>
</template>

<style scoped>
.random-page {
  position: fixed;
  inset: 0;
  overflow: auto;
  padding: 24px;
}

.page-content {
  display: flex;
  min-height: 100%;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  width: min(100%, 488px);
  margin: 0 auto;
}

.generator-card {
  flex: 0 0 auto;
  width: 100%;
  padding: 32px;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background: var(--color-background);
  box-shadow: 0 16px 48px rgb(0 0 0 / 18%);
  transition:
    background-color 0.25s ease,
    border-color 0.25s ease,
    color 0.25s ease;
}

.back-link {
  position: fixed;
  top: 16px;
  left: 16px;
  z-index: 1;
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-background);
  transition:
    transform 0.18s ease,
    background-color 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.18s ease;
}

@media (hover: hover) {
  .back-link:hover {
    transform: translateY(-2px);
    border-color: var(--color-border-hover);
    box-shadow: 0 5px 14px rgb(0 0 0 / 14%);
  }
}

.back-link:active {
  transform: translateY(0) scale(0.96);
}

h1 {
  margin: 0 0 24px;
  color: var(--color-heading);
  font-size: 28px;
  font-weight: 600;
  text-align: center;
}

.generator-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.random-expression,
.range-inputs {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--color-heading);
}

.random-expression {
  flex-wrap: wrap;
  font-size: 17px;
}

.range-inputs {
  gap: 5px;
}

.expression-input {
  width: 76px;
  min-width: 0;
  padding: 8px 6px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-background-soft);
  color: var(--color-text);
  font: inherit;
  text-align: center;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease,
    box-shadow 0.18s ease,
    transform 0.12s ease;
}

@media (hover: hover) {
  .expression-input:hover {
    border-color: var(--color-border-hover);
  }
}

.expression-input:active {
  transform: scale(0.97);
}

.count-input {
  width: 68px;
}

.expression-input:focus-visible,
button:focus-visible,
.back-link:focus-visible {
  outline: 2px solid hsla(160, 100%, 37%, 1);
  outline-offset: 2px;
}

.unique-option {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--color-heading);
  cursor: pointer;
}

.unique-option input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.toggle-track {
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: 999px;
  background: #687080;
  transition:
    background 0.2s,
    transform 0.15s ease,
    filter 0.15s ease;
}

.toggle-track::after {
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

.unique-option input:checked + .toggle-track {
  background: hsla(160, 100%, 37%, 1);
}

.unique-option input:checked + .toggle-track::after {
  transform: translateX(18px);
}

.unique-option input:focus-visible + .toggle-track {
  outline: 2px solid hsla(160, 100%, 37%, 1);
  outline-offset: 3px;
}

@media (hover: hover) {
  .unique-option:hover .toggle-track {
    filter: brightness(1.1);
  }
}

.unique-option:active .toggle-track {
  transform: scale(1.06);
}

.error-message {
  margin: 0;
  color: #d33;
}

.generate-button {
  padding: 10px 16px;
  border: 1px solid hsla(160, 100%, 37%, 1);
  border-radius: 8px;
  background: hsla(160, 100%, 37%, 1);
  color: white;
  cursor: pointer;
  font: inherit;
  font-weight: 600;
  transition:
    transform 0.16s ease,
    box-shadow 0.18s ease,
    filter 0.18s ease;
}

@media (hover: hover) {
  .generate-button:hover {
    transform: translateY(-2px);
    filter: brightness(1.08);
    box-shadow: 0 7px 18px rgb(19 168 118 / 28%);
  }
}

.generate-button:active {
  transform: translateY(0) scale(0.97);
  filter: brightness(0.96);
  box-shadow: none;
}

.result-history {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 14px;
  width: 100%;
}

.history-card {
  flex: 0 0 auto;
  padding: 18px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--color-background-soft);
  color: var(--color-heading);
  transition:
    background-color 0.25s ease,
    border-color 0.25s ease,
    color 0.25s ease;
}

.generated-time {
  margin: 0 0 8px;
  color: var(--color-text);
  opacity: 0.7;
  font-size: 12px;
}

.result-details {
  margin: 0 0 12px;
  color: var(--color-heading);
  font-size: 15px;
}

.result-code {
  margin: 0;
  padding: 12px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: var(--color-background-mute);
  color: var(--color-text);
  font-size: 14px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
  transition:
    background-color 0.25s ease,
    border-color 0.25s ease,
    color 0.25s ease;
}

@media (max-width: 480px) {
  .generator-card {
    padding: 24px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .generator-card,
  .back-link,
  .expression-input,
  .toggle-track,
  .generate-button,
  .history-card,
  .result-code {
    transition-duration: 0.01ms;
  }
}
</style>
