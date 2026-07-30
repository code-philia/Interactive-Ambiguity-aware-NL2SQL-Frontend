import { databaseCatalog } from '../../mocks/catalog'
import type {
  AnalyzeInput,
  ExecuteInput,
  Nl2SqlService,
  QueryExecution,
  ResolveInput,
  ServiceError,
  TurnResponse,
} from './types'

interface MockServiceOptions {
  delayMs?: number
}

interface SessionRecord {
  step: number
  metric?: string
  period?: string
}

const sessions = new Map<string, SessionRecord>()

export function createMockNl2SqlService(
  options: MockServiceOptions = {},
): Nl2SqlService {
  const delayMs = options.delayMs ?? 250

  return {
    async listDatabases() {
      await delay(delayMs)
      return databaseCatalog
    },
    async analyze(input: AnalyzeInput) {
      await delay(delayMs)
      const sessionId = `mock-${sessions.size + 1}`
      sessions.set(sessionId, { step: 0 })

      if (input.query.toLowerCase().includes('total orders')) {
        return readyResponse(sessionId, 'Show total orders by region')
      }

      return {
        sessionId,
        status: 'needs_clarification',
        questions: [
          {
            id: 'metric',
            type: 'single_choice',
            prompt: 'Which revenue metric should be used?',
            description: 'Revenue can mean gross revenue before discounts or net revenue after discounts.',
            options: [
              {
                id: 'gross',
                label: 'Gross revenue',
                value: 'gross_revenue',
                description: 'Use orders.gross_revenue before discounts.',
              },
              {
                id: 'net',
                label: 'Net revenue',
                value: 'net_revenue',
                description: 'Use orders.net_revenue after discounts.',
              },
            ],
            allowOther: true,
            required: true,
          },
        ],
      }
    },
    async resolve(input: ResolveInput) {
      await delay(delayMs)
      const session = sessions.get(input.sessionId)
      if (!session) throw serviceError('SESSION_EXPIRED', 'Session expired.', false)

      if (session.step === 0) {
        session.step = 1
        session.metric = input.answer.value
        return {
          sessionId: input.sessionId,
          status: 'needs_clarification',
          questions: [
            {
              id: 'period',
              type: 'text',
              prompt: 'Which reporting period should the query use?',
              description: 'Use a business-friendly period such as a quarter, month, or date range.',
              placeholder: 'Example: 2025 Q4',
              required: true,
            },
          ],
          rewrittenQuery: `Show ${session.metric} by region`,
        }
      }

      session.period = input.answer.value
      return readyResponse(
        input.sessionId,
        `Show ${session.metric ?? 'gross_revenue'} by region for ${session.period}`,
        session.metric ?? 'gross_revenue',
      )
    },
    async executeReadonly(input: ExecuteInput) {
      await delay(delayMs)
      if (/^\s*(delete|update|insert|drop|alter|create|truncate)\b/i.test(input.sql)) {
        throw serviceError(
          'READ_ONLY_VIOLATION',
          'The backend rejected this SQL because it is not read-only.',
          false,
        )
      }

      return {
        columns: [
          { key: 'region', label: 'Region', dataType: 'text' },
          { key: 'gross_revenue', label: 'Gross revenue', dataType: 'numeric' },
          { key: 'orders', label: 'Orders', dataType: 'integer' },
        ],
        rows: [
          { region: 'APAC', gross_revenue: 128400, orders: 421 },
          { region: 'EMEA', gross_revenue: 97300, orders: 338 },
          { region: 'AMER', gross_revenue: 142900, orders: 507 },
        ],
        rowCount: 3,
        truncated: false,
        executionMs: 84,
      } satisfies QueryExecution
    },
  }
}

function readyResponse(
  sessionId: string,
  rewrittenQuery: string,
  metric = 'gross_revenue',
): TurnResponse {
  return {
    sessionId,
    status: 'ready',
    questions: [],
    rewrittenQuery,
    sql: `select region, sum(${metric}) as gross_revenue, count(*) as orders from orders group by region order by gross_revenue desc`,
  }
}

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function serviceError(
  code: ServiceError['code'],
  message: string,
  retryable: boolean,
): ServiceError {
  return { code, message, retryable }
}
