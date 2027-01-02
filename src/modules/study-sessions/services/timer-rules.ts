import type { TimerClock } from '../types';

const LONG_TIMER_SECONDS = 4 * 60 * 60;

export function elapsedSeconds(clock: TimerClock, now: number): number {
  const running = clock.startedAt === null ? 0 : Math.max(0, now - clock.startedAt);
  return Math.floor(clock.accumulatedSeconds + running / 1000);
}

export function studiedMinutes(seconds: number): number {
  return Math.max(1, Math.floor(seconds / 60));
}

export function isEarlyFinish(seconds: number, blockMinutes: number): boolean {
  return seconds < blockMinutes * 60;
}

export function needsTimeConfirmation(seconds: number, blockMinutes: number): boolean {
  return seconds > blockMinutes * 2 * 60 || seconds > LONG_TIMER_SECONDS;
}

export function formatElapsed(seconds: number): string {
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}
