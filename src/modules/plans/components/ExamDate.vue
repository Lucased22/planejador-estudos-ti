<script setup lang="ts">
import { formatExamDate } from '../services/plan-rules';
import type { CalendarDate } from '../types';

defineProps<{ date: CalendarDate | null }>();
</script>

<template>
  <span v-if="date">Prova em <time :datetime="date">{{ formatExamDate(date) }}</time></span>
  <span v-else>Sem data da prova</span>
</template>
