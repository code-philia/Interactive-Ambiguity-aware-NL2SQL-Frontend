import { describe, expect, it } from 'vitest'
import {
  mapAmbiSqlAnalyzeResponse,
  mapServiceError,
} from './ambisql-adapter'

describe('mapAmbiSqlAnalyzeResponse', () => {
  it('maps AmbiSQL string flags into standard ready and clarification statuses', () => {
    expect(
      mapAmbiSqlAnalyzeResponse({
        session_id: 's1',
        is_clarified: 'False',
        ambiguities: [
          {
            id: 'time_range',
            question: 'Which time range?',
            options: ['last month', 'last quarter'],
          },
        ],
      }),
    ).toMatchObject({
      sessionId: 's1',
      status: 'needs_clarification',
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
      mapAmbiSqlAnalyzeResponse({
        session_id: 's2',
        is_clarified: 'True',
        sql_statement: 'select * from orders',
      }),
    ).toEqual({
      sessionId: 's2',
      status: 'ready',
      questions: [],
      sql: 'select * from orders',
    })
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
