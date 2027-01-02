import { describe, expect, it } from 'vitest';
import {
  isRoundFinished,
  moveBlock,
  nextBlock,
  skipBlock,
} from '@/modules/scheduling/services/block-rules';
import type { CycleBlock } from '@/modules/scheduling/types';
import type { Subject, TopicStatus } from '@/modules/subjects/types';

const block = (id: string, status: CycleBlock['status'] = 'pending'): CycleBlock => ({
  id,
  subjectId: 's1',
  minutes: 50,
  status,
  version: 1,
});
const subject = (...statuses: TopicStatus[]): Subject => ({
  id: 's1',
  name: 'Redes',
  weight: 3,
  difficulty: 2,
  isActive: true,
  version: 1,
  topics: statuses.map((status, i) => ({ id: `t${i}`, name: `T${i}`, status, version: 1 })),
});
const ids = (blocks: CycleBlock[]) => blocks.map((b) => b.id).join('');

describe('próximo Bloco (RF06, RN04, RN07, RN20)', () => {
  it('mostra o primeiro Bloco pendente com o primeiro Tópico pendente', () => {
    const next = nextBlock(
      [block('a', 'completed'), block('b'), block('c')],
      [subject('completed', 'dismissed', 'pending', 'pending')],
    );
    expect(next).toMatchObject({
      block: { id: 'b', minutes: 50 },
      subjectName: 'Redes',
      topic: { name: 'T2' },
      type: 'theory',
    });
  });

  it('mostra só a Disciplina quando não há Tópico pendente', () => {
    expect(nextBlock([block('a')], [subject()])).toMatchObject({
      subjectName: 'Redes',
      topic: null,
      type: 'theory',
    });
    expect(nextBlock([block('a')], [subject('completed', 'dismissed')])).toMatchObject({
      subjectName: 'Redes',
      topic: null,
      type: 'questions',
    });
    expect(nextBlock([block('a')], [subject('dismissed')])?.type).toBe('theory');
  });

  it('não há próximo Bloco com a Volta concluída', () => {
    const done = [block('a', 'completed')];
    expect(nextBlock(done, [subject()])).toBeNull();
    expect(isRoundFinished({ number: 1, blocks: done })).toBe(true);
    expect(isRoundFinished({ number: 1, blocks: [...done, block('b')] })).toBe(false);
  });

  it('pular move o Bloco para o fim da Volta', () => {
    expect(ids(skipBlock([block('a'), block('b'), block('c')], 'a'))).toBe('bca');
  });

  it('reordena apenas Blocos pendentes', () => {
    const list = [block('x', 'completed'), block('a'), block('b'), block('c')];
    expect(ids(moveBlock(list, 'c', -1))).toBe('acb');
    expect(ids(moveBlock(list, 'a', 1))).toBe('bac');
    expect(ids(moveBlock(list, 'a', -1))).toBe('abc');
    expect(ids(moveBlock(list, 'c', 1))).toBe('abc');
    expect(ids(moveBlock(list, 'x', 1))).toBe('abc');
  });
});
