<script setup lang="ts">
import SnowfallDemo from './SnowfallDemo.vue'
import { RouterLink } from 'vue-router'
</script>

<template>
  <div class="snowfall-page">
    <SnowfallDemo />
    <RouterLink class="home-button" to="/">返回主页</RouterLink>
  </div>
</template>

<style scoped>
.snowfall-page {
  position: fixed;
  inset: 0;
  overflow: auto;
}

.home-button {
  position: fixed;
  top: 16px;
  left: 16px;
  z-index: 10001;
  padding: 8px 12px;
  border: 1px solid #53627a;
  border-radius: 8px;
  background: rgba(15, 20, 30, 0.9);
  color: #e6edf6;
  text-decoration: none;
}
</style>
