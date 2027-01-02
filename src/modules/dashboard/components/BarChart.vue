<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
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
let chart: Chart<'bar'> | null = null;

const height = computed(() => (props.horizontal ? `${props.values.length * 36 + 40}px` : '200px'));
const shorten = (label: string) => (label.length > 18 ? `${label.slice(0, 17)}…` : label);

function draw() {
  chart?.destroy();
  if (!canvas.value) return;
  const top = props.max ?? Math.max(...props.values, 1);
  const stepSize = props.steps?.find((step) => top / step <= 5);
  const valueAxis = {
    beginAtZero: true,
    max: props.max,
    ticks: { maxTicksLimit: 6, stepSize, precision: 0, callback: (v: string | number) => props.format(Number(v)) },
  };
  const labelAxis = {
    grid: { display: false },
    ticks: {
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
        { data: props.values, backgroundColor: getComputedStyle(canvas.value).getPropertyValue('--color-primary').trim(), borderRadius: 4, maxBarThickness: 40 },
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
          callbacks: { label: (item) => props.format(Number(item.raw)) },
        },
      },
    },
  });
}

onMounted(draw);
watch(() => [props.labels, props.values], draw);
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
