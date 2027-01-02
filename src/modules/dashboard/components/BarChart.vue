<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useTheme } from '@/shared/useTheme';
import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

const props = defineProps<{
  labels: string[];
  values: number[];
  format: (value: number) => string;
  horizontal?: boolean;
  max?: number;
  steps?: number[];
}>();

const canvas = ref<HTMLCanvasElement | null>(null);
const { resolved } = useTheme();
let chart: Chart<'bar'> | null = null;

const height = computed(() => (props.horizontal ? `${props.values.length * 36 + 40}px` : '200px'));
const shorten = (label: string) => (label.length > 18 ? `${label.slice(0, 17)}…` : label);

function draw() {
  chart?.destroy();
  if (!canvas.value) return;
  const style = getComputedStyle(canvas.value);
  const token = (name: string) => style.getPropertyValue(name).trim();
  const muted = token('--color-text-muted');
  const top = props.max ?? Math.max(...props.values, 1);
  const stepSize = props.steps?.find((step) => top / step <= 5);
  const valueAxis = {
    beginAtZero: true,
    max: props.max,
    grid: { color: token('--color-border') },
    border: { display: false },
    ticks: { color: muted, maxTicksLimit: 6, stepSize, precision: 0, callback: (v: string | number) => props.format(Number(v)) },
  };
  const labelAxis = {
    grid: { display: false },
    border: { display: false },
    ticks: {
      color: muted,
      autoSkip: false,
      maxRotation: 0,
      callback: (_: string | number, index: number) => shorten(props.labels[index] ?? ''),
    },
  };
  chart = new Chart(canvas.value, {
    type: 'bar',
    data: {
      labels: props.labels,
      datasets: [
        {
          data: props.values,
          backgroundColor: token('--color-chart'),
          borderRadius: 6,
          maxBarThickness: props.horizontal ? 20 : 36,
        },
      ],
    },
    options: {
      indexAxis: props.horizontal ? 'y' : 'x',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      scales: props.horizontal ? { x: valueAxis, y: labelAxis } : { x: labelAxis, y: valueAxis },
      plugins: {
        tooltip: {
          backgroundColor: token('--color-text'),
          titleColor: token('--color-surface'),
          bodyColor: token('--color-surface'),
          displayColors: false,
          callbacks: { label: (item) => props.format(Number(item.raw)) },
        },
      },
    },
  });
}

onMounted(draw);
watch(() => [props.labels, props.values, resolved.value], draw);
onUnmounted(() => chart?.destroy());
</script>

<template>
  <div class="bar-chart" :style="{ height }" aria-hidden="true">
    <canvas ref="canvas" />
  </div>
</template>

<style scoped>
.bar-chart {
  position: relative;
  margin: 1rem 0;
}
</style>
