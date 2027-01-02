import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INTERVALS,
  addDays,
  groupReviews,
  parseIntervals,
  postponeReview,
  scheduleReviews,
} from '@/modules/reviews/services/review-rules';
import type { Review } from '@/modules/reviews/types';

const completion = { id: 'c1', topicId: 't1', subjectId: 's1', completedOn: '2027-01-30' };
const schedule = (c = completion, intervals = DEFAULT_INTERVALS): Review[] =>
  scheduleReviews(c, intervals, (days) => `${c.id}-${days}`).map((r) => ({
    ...r,
    status: 'pending',
    version: 1,
  }));
const TODAY = '2027-02-01';

describe('Revisões (RF09, RN05, RN24)', () => {
  it('agenda em 1, 7 e 30 dias a partir da Conclusão', () => {
    expect(schedule().map((r) => [r.intervalDays, r.dueDate, r.completionId])).toEqual([
      [1, '2027-01-31', 'c1'],
      [7, '2027-02-06', 'c1'],
      [30, '2027-03-01', 'c1'],
    ]);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('adiar muda só a Revisão adiada', () => {
    const reviews = schedule();
    const result = postponeReview(reviews, 'c1-1', '2027-02-10', TODAY);
    expect(result).toEqual({
      ok: true,
      reviews: [{ ...reviews[0], dueDate: '2027-02-10' }, reviews[1], reviews[2]],
    });
  });

  it('adiamento exige data depois de hoje e do vencimento atual', () => {
    const reviews = schedule();
    expect(postponeReview(reviews, 'c1-1', TODAY, TODAY).ok).toBe(false);
    expect(postponeReview(reviews, 'c1-7', '2027-02-06', TODAY).ok).toBe(false);
    expect(postponeReview(reviews, 'c1-1', '', TODAY).ok).toBe(false);
    expect(postponeReview(reviews, 'c1-1', '2027-02-02', TODAY).ok).toBe(true);
  });

  it('separa vencidas, de hoje e futuras', () => {
    const reviews = schedule();
    const groups = groupReviews([...reviews].reverse(), '2027-02-06');
    expect(groups.overdue.map((r) => r.id)).toEqual(['c1-1']);
    expect(groups.today.map((r) => r.id)).toEqual(['c1-7']);
    expect(groups.upcoming.map((r) => r.id)).toEqual(['c1-30']);
    expect(groupReviews([{ ...reviews[0], status: 'dismissed' }], TODAY).overdue).toEqual([]);
  });

  it('valida os intervalos', () => {
    expect(parseIntervals('30, 2; 10')).toEqual({ ok: true, intervals: [2, 10, 30] });
    for (const bad of ['', '0', '1, 1', '1.5', 'a', '366', '1 2 3 4 5 6 7 8 9 10 11']) {
      expect(parseIntervals(bad).ok).toBe(false);
    }
  });
});
