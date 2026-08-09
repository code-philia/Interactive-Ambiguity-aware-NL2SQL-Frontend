import { describe, expect, it } from 'vitest'
import { PANCREAS_GT_SQL, PANCREAS_QUERY } from '../../mocks/pancreas-intention-tree'
import { createMockNl2SqlService } from './mock-service'
import type { ClarificationAnswer, ClarificationQuestion } from './types'

const expectedQuestionIds = [
  'question-1',
  'question-2',
  'question-3',
  'question-4',
  'question-5',
  'question-6',
  'question-7',
  'question-8-1',
  'question-8-2',
  'question-8-3',
  'question-8-4',
  'question-8-5',
  'question-8-6',
  'question-8-7',
  'question-9-1',
  'question-9-2',
]

describe('createMockNl2SqlService', () => {
  it('runs the fixed pancreas path with progressive complete snapshots', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })
    let response = await service.analyze({
      databaseId: 'transplant_allocation',
      dialect: 'PostgreSQL',
      query: PANCREAS_QUERY,
    })

    expect(response.status).toBe('needs_clarification')
    if (response.status !== 'needs_clarification') return
    expect(response.questions[0]?.id).toBe(expectedQuestionIds[0])
    expect(response.intentionTree.revision).toBe(0)
    expect(
      response.intentionTree.nodes.filter(
        (node) => node.kind === 'intention' && node.parentId === undefined,
      ),
    ).toHaveLength(9)
    expect(response.intentionTree.nodes.some((node) => node.id === 'intention-8-1')).toBe(false)

    for (let index = 1; index < expectedQuestionIds.length; index += 1) {
      const question = response.questions[0]!
      response = await service.resolve({
        sessionId: response.sessionId,
        answer: answerFor(question),
      })
      expect(response.status).toBe('needs_clarification')
      if (response.status !== 'needs_clarification') return
      expect(response.questions[0]?.id).toBe(expectedQuestionIds[index])
      expect(response.intentionTree.revision).toBe(index)
      expect(
        response.intentionTree.nodes.filter(
          (node) => node.kind === 'question' && node.state === 'answering',
        ),
      ).toHaveLength(1)
    }

    const lastQuestion = response.questions[0]!
    const ready = await service.resolve({
      sessionId: response.sessionId,
      answer: answerFor(lastQuestion),
    })

    expect(ready.status).toBe('ready')
    if (ready.status !== 'ready') return
    expect(ready.intentionTree.revision).toBe(16)
    expect(
      ready.intentionTree.nodes.some(
        (node) => node.kind === 'question' && node.state === 'answering',
      ),
    ).toBe(false)
    expect(ready.sql).toBe(PANCREAS_GT_SQL)

    const execution = await service.executeReadonly({ sessionId: ready.sessionId, sql: ready.sql })
    expect(execution.rowCount).toBe(5)
    expect(execution.rows).toEqual([
      {
        recip_ref_reg: 'R700574',
        allc_region: 'Region_1',
        med_urgency: '3',
        hla_mis_count: 2,
        allocation_rank: 1,
      },
      {
        recip_ref_reg: 'R190279',
        allc_region: 'Region_10',
        med_urgency: 'Status 1B',
        hla_mis_count: 4,
        allocation_rank: 1,
      },
      {
        recip_ref_reg: 'R433341',
        allc_region: 'Region_10',
        med_urgency: '3',
        hla_mis_count: 3,
        allocation_rank: 2,
      },
      {
        recip_ref_reg: 'R902834',
        allc_region: 'Region_2',
        med_urgency: 'Status 1A',
        hla_mis_count: 4,
        allocation_rank: 1,
      },
      {
        recip_ref_reg: 'R793905',
        allc_region: 'Region_2',
        med_urgency: '2',
        hla_mis_count: 1,
        allocation_rank: 2,
      },
    ])
    expect(execution.columns.map((column) => column.key)).toEqual([
      'recip_ref_reg',
      'allc_region',
      'med_urgency',
      'hla_mis_count',
      'allocation_rank',
    ])
  })

  it('keeps the fixed path after an escape answer', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })
    const analyze = await service.analyze({
      databaseId: 'transplant_allocation',
      dialect: 'PostgreSQL',
      query: PANCREAS_QUERY,
    })
    if (analyze.status !== 'needs_clarification') return
    const question = analyze.questions[0]!
    if (question.type !== 'single_choice') return
    const escape = question.escapeOptions[0]!

    const next = await service.resolve({
      sessionId: analyze.sessionId,
      answer: {
        questionId: question.id,
        source: 'choice',
        selectedOptionIds: [escape.id],
        selectedIndices: [escape.backendIndex],
        value: escape.label,
      },
    })

    expect(next.status).toBe('needs_clarification')
    if (next.status !== 'needs_clarification') return
    expect(next.questions[0]?.id).toBe('question-2')
    expect(next.intentionTree.revision).toBe(1)
  })

  it('blocks write operations through the service contract', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })

    await expect(
      service.executeReadonly({ sessionId: 's1', sql: 'delete from orders' }),
    ).rejects.toMatchObject({ code: 'READ_ONLY_VIOLATION', retryable: false })
  })
})

function answerFor(question: ClarificationQuestion): ClarificationAnswer {
  if (question.type === 'text') {
    return { questionId: question.id, source: 'text', value: 'Approved value' }
  }
  if (question.type === 'ranking') {
    return {
      questionId: question.id,
      source: 'ranking',
      orderOptionIds: question.options.map((option) => option.id),
      order: question.options.map((option) => option.backendIndex),
      value: question.options.map((option) => option.label).join(' > '),
    }
  }
  if (question.type === 'grouping') {
    const group = question.initialGroups[0]!
    return {
      questionId: question.id,
      source: 'grouping',
      groups: { [group]: question.options.map((option) => option.id) },
      backendGroups: { [group]: question.options.map((option) => option.backendIndex) },
      value: `${group}: ${question.options.length}`,
    }
  }
  const option = question.options[0]!
  return {
    questionId: question.id,
    source: 'choice',
    selectedOptionIds: [option.id],
    selectedIndices: [option.backendIndex],
    value: option.label,
  }
}
