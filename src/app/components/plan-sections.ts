import type { IconName } from '@/shared/AppIcon.vue';

export interface PlanSection {
  path: string;
  label: string;
  icon: IconName;
  activeOnly?: boolean;
}

export const PLAN_SECTIONS: PlanSection[] = [
  { path: 'previsao', label: 'Previsão', icon: 'calendar', activeOnly: true },
  { path: 'revisoes', label: 'Revisões', icon: 'review' },
  { path: 'sessoes', label: 'Sessões', icon: 'clock' },
  { path: 'disciplinas', label: 'Disciplinas', icon: 'book' },
  { path: 'ciclo', label: 'Ciclo', icon: 'cycle' },
];

export const planPath = (planId: string, section: string) => `/planos/${planId}/${section}`;

export function currentPlanSection(path: string): { planId: string; section: string } | null {
  const match = /^\/planos\/([^/]+)\/([^/]+)$/.exec(path);
  if (!match || match[1] === 'novo') return null;
  return PLAN_SECTIONS.some((item) => item.path === match[2])
    ? { planId: match[1], section: match[2] }
    : null;
}
