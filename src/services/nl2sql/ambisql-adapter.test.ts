import { describe, expect, it } from 'vitest'
import {
  mapAmbiSqlAnalyzeResponse,
  mapServiceError,
} from './ambisql-adapter'

const clarificationTree = {
  revision: 0,
  nodes: [
    { id: 'intent-time', kind: 'intention', label: 'Choose time range', order: 1 },
    {
      id: 'tree-time-range',
      kind: 'question',
      parentId: 'intent-time',
      questionId: 'time_range',
      prompt: 'Which time range?',
      state: 'answering',
      order: 1,
    },
  ],
  edges: [
    { id: 'edge-time', source: 'intent-time', target: 'tree-time-range', order: 1 },
  ],
}

const readyTree = {
  revision: 1,
  nodes: [
    { id: 'intent-time', kind: 'intention', label: 'Choose time range', order: 1 },
    {
      id: 'tree-time-range',
      kind: 'question',
      parentId: 'intent-time',
      questionId: 'time_range',
      prompt: 'Which time range?',
      state: 'answered',
      order: 1,
    },
  ],
  edges: [
    { id: 'edge-time', source: 'intent-time', target: 'tree-time-range', order: 1 },
  ],
}

describe('mapAmbiSqlAnalyzeResponse', () => {
  it('maps AmbiSQL string flags into standard ready and clarification statuses', () => {
    expect(
      mapAmbiSqlAnalyzeResponse(
        {
          session_id: 's1',
          is_clarified: 'False',
          ambiguities: [
            {
              id: 'time_range',
              question: 'Which time range?',
              options: ['last month', 'last quarter'],
            },
          ],
        },
        clarificationTree,
      ),
    ).toMatchObject({
      sessionId: 's1',
      status: 'needs_clarification',
      intentionTree: clarificationTree,
      questions: [
        {
          id: 'time_range',
          type: 'single_choice',
          prompt: 'Which time range?',
          options: [
            {
              backendIndex: 0,
              label: 'last month',
            },
            {
              backendIndex: 1,
              label: 'last quarter',
            },
          ],
        },
      ],
    })

    expect(
      mapAmbiSqlAnalyzeResponse(
        {
          session_id: 's2',
          is_clarified: 'True',
          sql_statement: 'select * from orders',
        },
        readyTree,
      ),
    ).toEqual({
      sessionId: 's2',
      status: 'ready',
      questions: [],
      intentionTree: readyTree,
      sql: 'select * from orders',
    })
  })

  it('rejects a response without an independently supplied tree payload', () => {
    expect(() =>
      mapAmbiSqlAnalyzeResponse(
        {
          session_id: 's1',
          is_clarified: 'False',
          ambiguities: [{ id: 'time_range', question: 'Which time range?' }],
        },
        undefined,
      ),
    ).toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }))
  })
})

describe('mapServiceError', () => {
  it('returns retryable structured errors for network and session failures', () => {
    expect(mapServiceError(new TypeError('Failed to fetch'))).toMatchObject({
      code: 'NETWORK_ERROR',
      retryable: true,
    })

    expect(mapServiceError({ status: 410, message: 'expired' })).toEqual({
      code: 'SESSION_EXPIRED',
      message: 'expired',
      retryable: false,
    })
  })
})
