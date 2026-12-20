<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import TitleGreeting from '../components/TitleGreeting.vue'
import TransButton from '../components/TransButton.vue'

const curTime = ref(new Date())
let timeInterval: number | undefined

onMounted(() => {
  timeInterval = window.setInterval(() => {
    curTime.value = new Date()
  }, 10)
})

onBeforeUnmount(() => {
  if (timeInterval !== undefined) {
    window.clearInterval(timeInterval)
  }
})
</script>

<template>
  <header>
    <img alt="Vue logo" class="logo" src="../assets/logo.svg" width="125" height="125" />
    <div class="main">
      <TitleGreeting />
    </div>
  </header>

  <main>
    <a href="#" class="trans-underline">Go to top</a>
    <br />
    <span>Current time: </span><span class="covered" title="哈哈，被你发现了">{{ curTime }}</span>
    <br />
    <TransButton />
    <br />
    <RouterLink class="snow-demo-button" to="/snow">查看降雪演示</RouterLink>
    <br />
    <RouterLink class="snow-demo-button" to="/random">随机数生成器</RouterLink>
  </main>
</template>

<style scoped>
.snow-demo-button {
  display: inline-block;
  margin-top: 1rem;
  padding: 0.6rem 1rem;
  border: 1px solid currentColor;
  border-radius: 0.5rem;
  transition:
    transform 0.18s ease,
    background-color 0.2s ease,
    box-shadow 0.18s ease;
}

@media (hover: hover) {
  .snow-demo-button:hover {
    transform: translateY(-2px);
    box-shadow: 0 5px 14px rgb(0 0 0 / 16%);
  }
}

.snow-demo-button:active {
  transform: translateY(0) scale(0.96);
}

header {
  line-height: 1.5;
}

.logo {
  display: block;
  margin: 0 auto 2rem;
}

@media (min-width: 1024px) {
  header {
    display: flex;
    place-items: center;
    padding-right: calc(var(--section-gap) / 2);
  }

  .logo {
    margin: 0 2rem 0 0;
  }

  header .main {
    display: flex;
    place-items: flex-start;
    flex-wrap: wrap;
  }
}
</style>
