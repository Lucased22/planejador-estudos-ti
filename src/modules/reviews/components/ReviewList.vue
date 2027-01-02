<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { getReviewService } from '@/infrastructure/supabase';
import { useCurrentDay } from '@/modules/auth/composables/useCurrentDay';
import { formatExamDate } from '@/modules/plans/services/plan-rules';
import type { CalendarDate } from '@/modules/plans/types';
import { subjectAndTopicNames } from '@/modules/subjects/services/subject-rules';
import type { Subject } from '@/modules/subjects/types';
import ErrorAlert from '@/shared/ErrorAlert.vue';
import { useReviewSaver } from '../composables/useReviewSaver';
import { earliestPostponement, postponeReview } from '../services/review-rules';
import type { Review } from '../types';

const PAGE = 30;
const props = defineProps<{
  planId: string;
  groups: { key: string; title: string; reviews: Review[] }[];
  subjects: Subject[];
  today: CalendarDate;
  reload: () => Promise<unknown>;
  fromHome?: boolean;
}>();

const currentDay = useCurrentDay();
const names = computed(() => subjectAndTopicNames(props.subjects));
const root = ref<HTMLElement | null>(null);
const { saving, failure, success, save, clear } = useReviewSaver(
  () => props.reload(),
  () => (panel.value = null),
);
watch(success, (message) => {
  if (message) void focus('[data-feedback]');
});
const limit = ref(PAGE);
const panel = ref<{ review: Review; mode: 'postpone' | 'dismiss' } | null>(null);
const date = ref('');
const dateError = ref('');

const label = (review: Review) =>
  `Revisão de ${names.value.get(review.topicId)} em ${formatExamDate(review.dueDate)}`;
const completeLink = (review: Review) =>
  `/planos/${props.planId}/sessoes?revisao=${review.id}${props.fromHome ? '&origem=inicio' : ''}`;

async function focus(selector: string) {
  await nextTick();
  (root.value?.querySelector<HTMLElement>(selector) ?? root.value)?.focus();
}

function open(review: Review, mode: 'postpone' | 'dismiss') {
  if (saving.value) return;
  clear();
  dateError.value = '';
  date.value = earliestPostponement(review.dueDate, currentDay());
  panel.value = { review, mode };
  void focus('[data-panel-focus]');
}

function close() {
  if (saving.value || !panel.value) return;
  const { review, mode } = panel.value;
  panel.value = null;
  clear();
  void focus(`#${mode}-${review.id}`);
}

function postpone(review: Review, dueDate?: CalendarDate) {
  const today = currentDay();
  const target = dueDate ?? earliestPostponement(review.dueDate, today);
  void save(
    () => getReviewService().postpone(review, target, today),
    `Revisão adiada para ${formatExamDate(target)}.`,
  );
}

function submitDate() {
  const review = panel.value?.review;
  if (!review) return;
  if (saving.value) return;
  clear();
  const result = postponeReview([review], review.id, date.value, currentDay());
  dateError.value = result.ok ? '' : result.error;
  if (result.ok) postpone(review, date.value);
}

function dismiss(review: Review) {
  void save(() => getReviewService().dismiss(review), 'Revisão dispensada.');
}
</script>

<template>
  <div ref="root" tabindex="-1">
    <div class="subject-feedback">
      <ErrorAlert v-if="failure" :message="failure.message" :retry="failure.retry" />
      <div v-if="saving" class="alert plans-feedback subject-feedback__saving" role="status">
        Salvando...
      </div>
      <div
        v-else-if="success"
        class="alert alert--success plans-feedback"
        role="status"
        tabindex="-1"
        data-feedback
      >
        {{ success }}
      </div>
    </div>

    <template v-for="group in groups" :key="group.key">
      <section v-if="group.reviews.length > 0" class="review-group" :aria-labelledby="`grupo-${group.key}`">
        <component :is="fromHome ? 'h3' : 'h2'" :id="`grupo-${group.key}`" class="model-section__title">
          {{ group.title }} ({{ group.reviews.length }})
        </component>
        <ul class="plan-list">
          <li v-for="review in group.reviews.slice(0, limit)" :key="review.id" class="plan-item">
            <div class="plan-item__info session-item">
              <p class="plan-name">{{ names.get(review.topicId) }}</p>
              <p>{{ names.get(review.subjectId) }}</p>
              <p class="muted-text">
                <time :datetime="review.dueDate">{{ formatExamDate(review.dueDate) }}</time>
                · {{ review.intervalDays === 1 ? '1 dia' : `${review.intervalDays} dias` }} após a
                conclusão
              </p>
            </div>

            <form
              v-if="panel?.review.id === review.id && panel.mode === 'postpone'"
              class="form-stack session-item__full"
              novalidate
              @submit.prevent="submitDate"
            >
              <div class="field">
                <label :for="`data-${review.id}`" class="field__label">Nova data</label>
                <input
                  :id="`data-${review.id}`"
                  v-model="date"
                  type="date"
                  class="input"
                  data-panel-focus
                  :min="earliestPostponement(panel.review.dueDate, today)"
                  :aria-invalid="Boolean(dateError)"
                  :aria-describedby="dateError ? `erro-${review.id}` : undefined"
                />
                <p v-if="dateError" :id="`erro-${review.id}`" class="field__error" role="alert">
                  {{ dateError }}
                </p>
              </div>
              <div class="actions-row">
                <button type="submit" class="button button--primary" :aria-disabled="saving">
                  Salvar data
                </button>
                <button type="button" class="button button--secondary" @click="close">
                  Cancelar
                </button>
              </div>
            </form>

            <div
              v-else-if="panel?.review.id === review.id"
              class="session-item__full"
              role="group"
              :aria-labelledby="`dispensa-${review.id}`"
            >
              <p :id="`dispensa-${review.id}`" class="session-confirm">
                Dispensar esta Revisão? Ela sai da lista.
              </p>
              <div class="actions-row">
                <button
                  type="button"
                  class="button button--danger"
                  :aria-disabled="saving"
                  @click="dismiss(panel.review)"
                >
                  Sim, dispensar
                </button>
                <button
                  type="button"
                  class="button button--secondary"
                  data-panel-focus
                  @click="close"
                >
                  Cancelar
                </button>
              </div>
            </div>

            <div v-else class="actions-row session-item__full">
              <RouterLink
                :to="completeLink(review)"
                class="button button--primary"
                :aria-label="`Concluir ${label(review)}`"
              >
                Concluir
              </RouterLink>
              <button
                v-if="review.dueDate <= today"
                type="button"
                class="button button--secondary"
                :aria-disabled="saving"
                :aria-label="`Adiar para amanhã a ${label(review)}`"
                @click="postpone(review)"
              >
                Adiar para amanhã
              </button>
              <button
                :id="`postpone-${review.id}`"
                type="button"
                class="button button--secondary"
                :aria-label="`Escolher data para a ${label(review)}`"
                @click="open(review, 'postpone')"
              >
                Escolher data
              </button>
              <button
                :id="`dismiss-${review.id}`"
                type="button"
                class="button button--secondary"
                :aria-label="`Dispensar ${label(review)}`"
                @click="open(review, 'dismiss')"
              >
                Dispensar
              </button>
            </div>
          </li>
        </ul>
        <button
          v-if="group.reviews.length > limit"
          type="button"
          class="button button--secondary"
          @click="limit += PAGE"
        >
          Mostrar mais
        </button>
      </section>
    </template>
  </div>
</template>
