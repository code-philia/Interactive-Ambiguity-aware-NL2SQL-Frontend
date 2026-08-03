import { describe, expect, it } from 'vitest'
import { createMockNl2SqlService } from './mock-service'

describe('createMockNl2SqlService', () => {
  it('runs the deterministic constructor reliability scenario across four QA types', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })
    const analyze = await service.analyze({
      databaseId: 'sports_events_large',
      dialect: 'PostgreSQL',
      query: 'Show the top 20 most reliable constructors with at least 10 non-retired races',
    })

    expect(analyze.status).toBe('needs_clarification')
    if (analyze.status !== 'needs_clarification') return
    expect(analyze.questions[0]?.type).toBe('single_choice')

    const fillIn = await service.resolve({
      sessionId: analyze.sessionId,
      answer: {
        questionId: analyze.questions[0]!.id,
        source: 'choice',
        selectedOptionIds: ['option-0'],
        selectedIndices: [0],
        value: 'Finish-rate reliability',
      },
    })

    expect(fillIn.status).toBe('needs_clarification')
    if (fillIn.status !== 'needs_clarification') return
    expect(fillIn.questions[0]).toMatchObject({
      type: 'text',
      prompt: 'Which supporting race counts should be returned as performance details?',
      placeholder: 'Example: Total and completed race counts',
    })

    const ranking = await service.resolve({
      sessionId: fillIn.sessionId,
      answer: {
        questionId: fillIn.questions[0]!.id,
        source: 'text',
        value: 'Total and completed race counts',
      },
    })

    expect(ranking.status).toBe('needs_clarification')
    if (ranking.status !== 'needs_clarification') return
    expect(ranking.questions[0]?.type).toBe('ranking')
    if (ranking.questions[0]?.type !== 'ranking') return
    expect(ranking.questions[0].prompt).toBe(
      'Rank the result ordering rules from primary to secondary.',
    )
    expect(ranking.questions[0].options.map((option) => option.label)).toEqual([
      'Higher reliability rate first',
      'More total races first',
    ])

    const grouping = await service.resolve({
      sessionId: ranking.sessionId,
      answer: {
        questionId: ranking.questions[0]!.id,
        source: 'ranking',
        orderOptionIds: ['option-0', 'option-1'],
        order: [0, 1],
        value: 'Higher reliability rate first > More total races first',
      },
    })

    expect(grouping.status).toBe('needs_clarification')
    if (grouping.status !== 'needs_clarification') return
    expect(grouping.questions[0]?.type).toBe('grouping')
    if (grouping.questions[0]?.type !== 'grouping') return
    expect(grouping.questions[0].prompt).toBe(
      'How should the result fields be organized? Assign each field to "Constructor identity" or "Performance details".',
    )
    expect(grouping.questions[0].initialGroups).toEqual([
      'Constructor identity',
      'Performance details',
    ])
    expect(grouping.questions[0].options.map((option) => option.label)).toEqual([
      'Constructor identifier',
      'Constructor name',
      'Total races started',
      'Completed races',
      'Reliability rate percentage',
    ])

    const ready = await service.resolve({
      sessionId: grouping.sessionId,
      answer: {
        questionId: grouping.questions[0]!.id,
        source: 'grouping',
        groups: {
          'Constructor identity': ['option-0', 'option-1'],
          'Performance details': ['option-2', 'option-3', 'option-4'],
        },
        backendGroups: {
          'Constructor identity': [0, 1],
          'Performance details': [2, 3, 4],
        },
        value: 'Constructor identity: 2, Performance details: 3',
      },
    })

    expect(ready.status).toBe('ready')
    if (ready.status !== 'ready') return

    const execution = await service.executeReadonly({
      sessionId: ready.sessionId,
      sql: ready.sql,
    })

    expect(execution.rowCount).toBe(5)
    expect(execution.columns.map((column) => column.key)).toEqual([
      'cstr_key',
      'namelabel',
      'total_races',
      'completed_races',
      'reliability_rate',
    ])
  })

  it('blocks write operations through the service contract', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })

    await expect(
      service.executeReadonly({
        sessionId: 's1',
        sql: 'delete from orders',
      }),
    ).rejects.toMatchObject({
      code: 'READ_ONLY_VIOLATION',
      retryable: false,
    })
  })
})
