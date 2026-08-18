import { describe, expect, it } from 'vitest'
import { PANCREAS_GT_SQL, PANCREAS_QUERY } from '../../mocks/pancreas-intention-tree'
import { createMockNl2SqlService } from './mock-service'
import type {
  ClarificationAnswer,
  ClarificationQuestion,
  SpeculationDraft,
} from './types'

const EXPECTED_SPECULATIVE_CHART_TITLES = [
  'Matches by allocation region',
  'Matches by allocation region',
  'HLA mismatches by patient',
  'Matches by allocation region',
  'Matches by urgency status',
  'Matches by HLA mismatch count',
  'Current output order by patient',
  'Average HLA mismatches by urgency status',
  'Current Allocation Policy order by patient',
  'Matches by proposed urgency priority',
  'Matches by displayed urgency status',
  'Ranks after urgency ordering',
  'HLA mismatches by patient',
  'Ranks after the tie-breaking policy',
  'Ranks within allocation regions',
  'Final rank values within allocation regions',
]

describe('createMockNl2SqlService phase 5', () => {
  it('runs the fixed 16-question path with complete projections and authoritative history', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })
    let response = await service.analyze({
      databaseId: 'transplant_allocation', dialect: 'PostgreSQL', query: PANCREAS_QUERY,
    })
    expect(response).toMatchObject({ status: 'needs_clarification', revision: 0, canUndo: false })
    expect(response.committedProjection.queryText).toBe(PANCREAS_QUERY)

    for (let index = 0; index < 16; index += 1) {
      if (response.status !== 'needs_clarification') throw new Error('Mock path ended early')
      response = await service.resolve({
        sessionId: response.sessionId,
        expectedRevision: response.revision,
        answer: answerFor(response.currentQuestion),
      })
      expect(response.revision).toBe(index + 1)
      expect(response.history).toHaveLength(index + 1)
      expect(response.intentionTree.revision).toBe(response.revision)
    }

    expect(response.status).toBe('ready')
    expect(response.canUndo).toBe(true)
    expect(response.committedProjection.result.totalRowCount).toBe(5)
    expect(response.committedProjection.chart?.type).toBe('bar')
    expect(JSON.stringify(response)).not.toContain(PANCREAS_GT_SQL)
  })

  it('keeps speculation side-effect free and serves the second cursor page', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })
    const response = await service.analyze({
      databaseId: 'transplant_allocation', dialect: 'PostgreSQL', query: PANCREAS_QUERY,
    })
    if (response.status !== 'needs_clarification') throw new Error('Expected question')
    const preview = await service.speculate({
      sessionId: response.sessionId,
      baseRevision: response.revision,
      questionId: response.currentQuestion.id,
      draft: { type: 'choice', selectedOptionIds: ['option-1'] },
      clientRequestId: 'client-1',
    })
    expect(preview).toMatchObject({
      sessionId: response.sessionId,
      baseRevision: 0,
      questionId: response.currentQuestion.id,
      clientRequestId: 'client-1',
    })
    expect(preview.projection.queryText).toBe(
      'Show pending matches whose matched organ type is Pancreas, with patient ID, region, urgency status, HLA mismatch number, and rank.',
    )
    const [{ start, end }] = preview.projection.queryTextHighlights
    expect(preview.projection.queryText.slice(start, end)).toBe('matched organ type is Pancreas')
    expect(response.history).toHaveLength(0)
    expect(response.revision).toBe(0)
    const cursor = preview.projection.result.firstPage.nextCursor
    expect(cursor).toBeTruthy()
    const page = await service.getResultPage({
      sessionId: response.sessionId,
      resultSetId: preview.projection.result.resultSetId,
      cursor: cursor!,
    })
    expect(page.loadedRowCount).toBe(5)
    expect(page.rows).toHaveLength(2)
  })

  it('returns a complete static interpretation and explicit highlight for every mock step', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })
    const chartTitles: string[] = []
    let response = await service.analyze({
      databaseId: 'transplant_allocation', dialect: 'PostgreSQL', query: PANCREAS_QUERY,
    })

    for (let index = 0; index < 16; index += 1) {
      if (response.status !== 'needs_clarification') throw new Error('Mock path ended early')
      const question = response.currentQuestion
      const preview = await service.speculate({
        sessionId: response.sessionId,
        baseRevision: response.revision,
        questionId: question.id,
        draft: draftFor(question),
        clientRequestId: `all-steps-${index}`,
      })
      expect(preview.projection.queryText).not.toMatch(
        /Interpret the current ambiguity as:|Apply the supplied clarification:|Use this precedence:|Preview the current urgency grouping/,
      )
      expect(preview.projection.queryTextHighlights).toHaveLength(1)
      const [{ start, end }] = preview.projection.queryTextHighlights
      expect(preview.projection.queryText.slice(start, end)).not.toBe('')
      expect(preview.projection.chart).not.toBeNull()
      expect(preview.projection.chart?.title).toBe(EXPECTED_SPECULATIVE_CHART_TITLES[index])
      expect(preview.projection.chart?.values.length).toBeGreaterThan(0)
      chartTitles.push(preview.projection.chart!.title)

      response = await service.resolve({
        sessionId: response.sessionId,
        expectedRevision: response.revision,
        answer: answerFor(question),
      })
      expect(response.committedProjection.queryText).toBe(preview.projection.queryText)
      expect(response.committedProjection.queryTextHighlights).toEqual([])
    }

    expect(new Set(chartTitles).size).toBeGreaterThanOrEqual(10)
  })

  it('invalidates speculative cursors after resolve and supports repeated Undo', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })
    const analyzed = await service.analyze({
      databaseId: 'transplant_allocation', dialect: 'PostgreSQL', query: PANCREAS_QUERY,
    })
    if (analyzed.status !== 'needs_clarification') throw new Error('Expected question')
    const preview = await service.speculate({
      sessionId: analyzed.sessionId,
      baseRevision: 0,
      questionId: analyzed.currentQuestion.id,
      draft: { type: 'choice', selectedOptionIds: ['option-1'] },
      clientRequestId: 'client-2',
    })
    const resolved = await service.resolve({
      sessionId: analyzed.sessionId,
      expectedRevision: 0,
      answer: answerFor(analyzed.currentQuestion),
      basedOnSpeculationId: preview.speculationId,
    })
    await expect(service.getResultPage({
      sessionId: analyzed.sessionId,
      resultSetId: preview.projection.result.resultSetId,
      cursor: preview.projection.result.firstPage.nextCursor!,
    })).rejects.toMatchObject({ code: 'RESULT_PAGE_EXPIRED' })

    const undone = await service.undoLast({
      sessionId: resolved.sessionId,
      expectedRevision: resolved.revision,
    })
    expect(undone).toMatchObject({ revision: 2, canUndo: false, status: 'needs_clarification' })
    expect(undone.history).toHaveLength(0)
    await expect(service.undoLast({
      sessionId: undone.sessionId,
      expectedRevision: undone.revision,
    })).rejects.toMatchObject({ code: 'UNDO_NOT_AVAILABLE' })
  })

  it('retains the legacy read-only operation without exposing it in the phase 5 UI', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })
    const execution = await service.executeReadonly({ sessionId: 'compatibility', sql: PANCREAS_GT_SQL })
    expect(execution.rows).toHaveLength(5)
    await expect(service.executeReadonly({ sessionId: 'compatibility', sql: 'delete from orders' }))
      .rejects.toMatchObject({ code: 'READ_ONLY_VIOLATION' })
  })
})

function answerFor(question: ClarificationQuestion): ClarificationAnswer {
  if (question.type === 'text') return { questionId: question.id, source: 'text', value: 'Approved value' }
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

function draftFor(question: ClarificationQuestion): SpeculationDraft {
  if (question.type === 'text') return { type: 'text', value: 'Approved value' }
  if (question.type === 'ranking') {
    return {
      type: 'ranking',
      status: 'explicitly_accepted',
      orderOptionIds: question.options.map((option) => option.id),
    }
  }
  if (question.type === 'grouping') {
    return {
      type: 'grouping',
      groups: { [question.initialGroups[0]!]: [question.options[0]!.id] },
      complete: false,
    }
  }
  return { type: 'choice', selectedOptionIds: [question.options[0]!.id] }
}
