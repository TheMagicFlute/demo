<script setup lang="ts">
import { useAppManager } from '../composables/useAppManager'

const { toggleTheme } = useAppManager()
</script>

<template>
  <el-button class="trans-button" @click="toggleTheme">trans theme</el-button>
</template>

<style lang="css" scoped>
.trans-button {
  color: hsla(160, 100%, 37%, 1);
  display: inline-block;
  margin-top: 1rem;
  padding: 0.6rem 1rem;
  border: 1px solid currentColor;
  border-radius: 0.5rem;
  cursor: pointer;
  transition:
    transform 0.18s ease,
    background-color 0.2s ease,
    box-shadow 0.18s ease;
}

@media (hover: hover) {
  .trans-button:hover {
    transform: translateY(-2px);
    box-shadow: 0 5px 14px rgb(0 0 0 / 16%);
  }
}

.trans-button:active {
  transform: translateY(0) scale(0.96);
}
</style>
