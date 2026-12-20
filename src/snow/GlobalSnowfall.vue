<!-- src/snow/GlobalSnowfall.vue -->
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useSnowfall } from "./useSnowfall";
import type { SnowfallOptions } from "./types";

const props = defineProps<{
  /** 关闭整个效果。 */
  disabled?: boolean;
  /** 覆盖引擎选项。 */
  options?: Partial<SnowfallOptions>;
  /** 主题：决定雪花颜色。不传则跟随系统 prefers-color-scheme。 */
  theme?: "light" | "dark";
  /** 是否允许用户通过 ?snow=off / localStorage 关闭。默认 true。 */
  allowUserToggle?: boolean;
}>();

const resolvedTheme = computed<"light" | "dark">(() => {
  if (props.theme) return props.theme;
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
});

const enabled = props.disabled === undefined ? undefined : ref(!props.disabled);

const snowfall = useSnowfall({
  enabled,
  options: props.options,
  theme: resolvedTheme,
  allowUserToggle: props.allowUserToggle !== false,
});

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled !== undefined) {
      snowfall.toggle(!disabled);
    }
  },
);
</script>
