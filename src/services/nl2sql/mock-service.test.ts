import { describe, expect, it } from 'vitest'
import { createMockNl2SqlService } from './mock-service'

describe('createMockNl2SqlService', () => {
  it('runs the deterministic multi-turn clarification scenario', async () => {
    const service = createMockNl2SqlService({ delayMs: 0 })
    const analyze = await service.analyze({
      databaseId: 'commerce',
      dialect: 'PostgreSQL',
      query: 'Show revenue by region',
    })

    expect(analyze.status).toBe('needs_clarification')
    if (analyze.status !== 'needs_clarification') return

    const firstResolve = await service.resolve({
      sessionId: analyze.sessionId,
      answer: {
        questionId: analyze.questions[0]!.id,
        source: 'option',
        optionId: 'gross',
        value: 'gross_revenue',
      },
    })

    expect(firstResolve.status).toBe('needs_clarification')
    if (firstResolve.status !== 'needs_clarification') return

    const ready = await service.resolve({
      sessionId: firstResolve.sessionId,
      answer: {
        questionId: firstResolve.questions[0]!.id,
        source: 'text',
        value: '2025 Q4',
      },
    })

    expect(ready.status).toBe('ready')
    if (ready.status !== 'ready') return

    const execution = await service.executeReadonly({
      sessionId: ready.sessionId,
      sql: ready.sql,
    })

    expect(execution.rowCount).toBe(3)
    expect(execution.columns.map((column) => column.key)).toEqual([
      'region',
      'gross_revenue',
      'orders',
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
