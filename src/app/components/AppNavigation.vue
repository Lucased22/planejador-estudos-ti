<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import AppIcon, { type IconName } from '@/shared/AppIcon.vue';
import ThemeSwitcher from '@/shared/ThemeSwitcher.vue';
import { usePlanNavStore } from '@/modules/plans/stores/usePlanNavStore';
import { PLAN_SECTIONS, planPath } from './plan-sections';

defineProps<{ busy: boolean }>();
const emit = defineEmits<{ signOut: [] }>();

const route = useRoute();
const store = usePlanNavStore();
const open = ref(false);
const toggle = ref<HTMLButtonElement | null>(null);
const closeButton = ref<HTMLButtonElement | null>(null);
const sidebar = ref<HTMLElement | null>(null);

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}

const main: NavItem[] = [
  { to: '/', label: 'Início', icon: 'home' },
  { to: '/painel', label: 'Painel', icon: 'chart' },
];
const plansItem: NavItem = { to: '/planos', label: 'Planos', icon: 'layers' };
const account: NavItem[] = [
  { to: '/perfil', label: 'Perfil', icon: 'user' },
  { to: '/perfil/dados', label: 'Exportação e restauração', icon: 'database' },
];

const shortcuts = computed<NavItem[]>(() => {
  const plan = store.activePlan;
  return plan
    ? PLAN_SECTIONS.map((item) => ({ ...item, to: planPath(plan.id, item.path) }))
    : [];
});
const quick = computed(() => [
  ...main,
  shortcuts.value.find((item) => item.to.endsWith('/revisoes')) ?? plansItem,
]);

function isCurrent(to: string) {
  if (to !== '/planos') return route.path === to;
  return route.path.startsWith('/planos') && !shortcuts.value.some((item) => item.to === route.path);
}
const inMore = computed(() => !quick.value.some((item) => isCurrent(item.to)));

async function show() {
  open.value = true;
  await nextTick();
  closeButton.value?.focus();
}

async function hide(restoreFocus = true) {
  if (!open.value) return;
  open.value = false;
  await nextTick();
  if (restoreFocus) toggle.value?.focus();
}

function onKeydown(event: KeyboardEvent) {
  if (!open.value) return;
  if (event.key === 'Escape') {
    void hide();
    return;
  }
  if (event.key !== 'Tab') return;
  const items = [
    ...(sidebar.value?.querySelectorAll<HTMLElement>(
      'a[href], button:not(:disabled), input:checked',
    ) ?? []),
  ];
  const edge = event.shiftKey ? items[0] : items[items.length - 1];
  if (document.activeElement === edge) {
    event.preventDefault();
    (event.shiftKey ? items[items.length - 1] : items[0])?.focus();
  }
}

watch(
  () => route.path,
  () => void hide(false),
);

function signOut() {
  void hide(false);
  emit('signOut');
}
</script>

<template>
  <div v-if="open" class="nav-backdrop" @click="hide()"></div>
  <aside
    id="menu-principal"
    ref="sidebar"
    class="sidebar"
    :class="{ 'sidebar--open': open }"
    aria-label="Menu"
    @keydown="onKeydown"
  >
    <div class="sidebar__top">
      <RouterLink to="/" class="brand">
        <span class="brand__mark"><AppIcon name="book" :size="16" /></span>
        Planejador de Estudos TI
      </RouterLink>
      <button
        ref="closeButton"
        type="button"
        class="button button--ghost button--icon sidebar__close"
        aria-label="Fechar menu"
        @click="hide()"
      >
        <AppIcon name="close" />
      </button>
    </div>

    <nav class="sidebar__nav" aria-label="Navegação principal" @click="hide(false)">
      <RouterLink v-for="item in main" :key="item.to" :to="item.to" class="nav-link">
        <AppIcon :name="item.icon" />{{ item.label }}
      </RouterLink>

      <template v-if="store.activePlan">
        <p class="nav-group">
          <span>Plano ativo</span>
          <strong :title="store.activePlan.name">{{ store.activePlan.name }}</strong>
        </p>
        <RouterLink v-for="item in shortcuts" :key="item.to" :to="item.to" class="nav-link">
          <AppIcon :name="item.icon" />{{ item.label }}
        </RouterLink>
      </template>
      <button v-else-if="store.failed" type="button" class="nav-link" @click.stop="store.refresh">
        <AppIcon name="review" />Recarregar atalhos
      </button>

      <RouterLink
        :to="plansItem.to"
        class="nav-link nav-link--separated"
        :class="{ 'is-current': isCurrent(plansItem.to) }"
      >
        <AppIcon :name="plansItem.icon" />{{ plansItem.label }}
      </RouterLink>
    </nav>

    <div class="sidebar__footer">
      <nav aria-label="Conta" @click="hide(false)">
        <RouterLink
          v-for="item in account"
          :key="item.to"
          :to="item.to"
          class="nav-link"
          :class="{ 'is-current': isCurrent(item.to) }"
        >
          <AppIcon :name="item.icon" />{{ item.label }}
        </RouterLink>
      </nav>
      <ThemeSwitcher compact class="sidebar__theme" />
      <button type="button" class="nav-link" :disabled="busy" @click="signOut">
        <AppIcon name="logout" />Sair
      </button>
    </div>
  </aside>

  <nav class="bottom-nav" aria-label="Atalhos">
    <RouterLink
      v-for="item in quick"
      :key="item.to"
      :to="item.to"
      :class="{ 'is-current': isCurrent(item.to) }"
    >
      <AppIcon :name="item.icon" :size="20" />{{ item.label }}
    </RouterLink>
    <button
      ref="toggle"
      type="button"
      aria-controls="menu-principal"
      :aria-expanded="open"
      :class="{ 'is-current': inMore }"
      @click="open ? hide() : show()"
    >
      <AppIcon name="menu" :size="20" />Mais
    </button>
  </nav>
</template>

<style scoped>
.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 40;
  width: var(--sidebar-width);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
  overflow-y: auto;
  scrollbar-width: thin;
  background: var(--color-surface);
  border-right: 1px solid var(--color-border);
}

.sidebar__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.brand {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1);
  white-space: nowrap;
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 700;
  text-decoration: none;
}

.brand__mark {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.sidebar__nav {
  flex: 1;
}

.sidebar__nav,
.sidebar__footer,
.sidebar__footer nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sidebar__footer {
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}

.sidebar__theme {
  margin: var(--space-1) 0;
}

.nav-group {
  margin: var(--space-3) var(--space-3) var(--space-1);
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  overflow-wrap: anywhere;
}

.nav-group strong {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  color: var(--color-text);
  font-size: var(--text-sm);
}

.nav-link {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 34px;
  padding: 6px var(--space-3);
  border: 0;
  border-radius: var(--radius);
  background: none;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 500;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: background-color var(--transition);
}

.nav-link--separated {
  margin-top: var(--space-2);
}

.nav-link:hover {
  background: var(--color-surface-muted);
  color: var(--color-text);
}

.nav-link.router-link-active,
.nav-link.is-current {
  background: var(--color-primary-bg);
  color: var(--color-link);
  font-weight: 600;
}

.nav-link:disabled {
  opacity: 0.6;
}

.bottom-nav,
.sidebar__close,
.nav-backdrop {
  display: none;
}

@media (max-width: 1023px) {
  .sidebar {
    width: min(300px, 88vw);
    visibility: hidden;
    transform: translateX(-100%);
    transition: transform var(--transition);
  }

  .sidebar--open {
    visibility: visible;
    transform: none;
  }

  .sidebar__close {
    display: inline-flex;
  }

  .nav-link {
    min-height: 44px;
  }

  .nav-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 35;
    background: rgb(2 6 23 / 50%);
  }

  .bottom-nav {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 30;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    height: calc(var(--bottom-nav-height) + env(safe-area-inset-bottom));
    padding-bottom: env(safe-area-inset-bottom);
    background: var(--color-surface);
    border-top: 1px solid var(--color-border);
  }

  .bottom-nav > * {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    border: 0;
    background: none;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }

  .bottom-nav > .is-current {
    color: var(--color-link);
    box-shadow: inset 0 2px 0 var(--color-link);
  }
}
</style>
