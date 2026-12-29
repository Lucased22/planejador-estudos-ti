import { describe, expect, it } from 'vitest'
import { builtInPlanModels } from '../../src/modules/plans/models/built-in-plan-models'

describe('modelos de plano (RF14, RN14)', () => {
  it('identifica cada modelo de forma única e informa sua fonte', () => {
    const ids = builtInPlanModels.map(({ id }) => id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(expect.arrayContaining([
      'anpd-2026-cargo-4',
      'bcb-auditor-2026-dados',
      'bcb-auditor-2026-ciberseguranca',
      'bnb-2027-pre-edital-desenvolvimento',
      'bnb-2027-pre-edital-infraestrutura',
      'tjam-2027-pre-edital-analista-sistemas',
    ]))
    for (const { sourceUrl } of builtInPlanModels) {
      expect(new URL(sourceUrl).protocol).toBe('https:')
    }
  })

  it('respeita os limites do formato e não atribui data aos pré-editais', () => {
    for (const { model, status } of builtInPlanModels) {
      expect(model.schema_version).toBe(1)
      expect(model.name.trim().length).toBeGreaterThan(0)
      expect(model.name.length).toBeLessThanOrEqual(200)
      if (status === 'pre-edital') expect(model.exam_date).toBeNull()
      if (model.exam_date !== null) {
        expect(model.exam_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        expect(new Date(model.exam_date).toISOString().slice(0, 10)).toBe(model.exam_date)
      }
      expect(model.subjects.length).toBeGreaterThanOrEqual(1)
      expect(model.subjects.length).toBeLessThanOrEqual(40)
      const names = model.subjects.map(({ name }) => name.trim().toLocaleLowerCase('pt-BR'))
      expect(new Set(names).size).toBe(names.length)
      for (const subject of model.subjects) {
        expect(subject.name.trim().length).toBeGreaterThan(0)
        expect(subject.name.length).toBeLessThanOrEqual(200)
        expect(Number.isInteger(subject.weight)).toBe(true)
        expect(subject.weight).toBeGreaterThanOrEqual(1)
        expect(subject.weight).toBeLessThanOrEqual(5)
        expect(Number.isInteger(subject.difficulty)).toBe(true)
        expect(subject.difficulty).toBeGreaterThanOrEqual(1)
        expect(subject.difficulty).toBeLessThanOrEqual(3)
        expect(subject.topics.length).toBeGreaterThanOrEqual(1)
        expect(subject.topics.length).toBeLessThanOrEqual(150)
        for (const topic of subject.topics) {
          expect(topic.trim().length).toBeGreaterThan(0)
          expect(topic.length).toBeLessThanOrEqual(200)
        }
      }
    }
  })
})
