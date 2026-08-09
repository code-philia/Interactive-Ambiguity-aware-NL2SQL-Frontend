import {
  PANCREAS_GT_SQL,
  PANCREAS_QUERY,
  PANCREAS_RESULT_ROWS,
  buildPancreasSnapshot,
  pancreasQuestions,
} from '../../mocks/pancreas-intention-tree'
import { databaseCatalog } from '../../mocks/catalog'
import { normalizeIntentionTree } from './intention-tree-adapter'
import type {
  AnalyzeInput,
  ClarificationAnswer,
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
  answers: ClarificationAnswer[]
}

let nextSessionId = 1

export function createMockNl2SqlService(
  options: MockServiceOptions = {},
): Nl2SqlService {
  const delayMs = options.delayMs ?? 250
  const sessions = new Map<string, SessionRecord>()

  return {
    async listDatabases() {
      await delay(delayMs)
      return databaseCatalog
    },
    async analyze(_input: AnalyzeInput) {
      await delay(delayMs)
      const sessionId = `mock-${nextSessionId++}`
      sessions.set(sessionId, { step: 0, answers: [] })
      return clarificationResponse(sessionId, 0)
    },
    async resolve(input: ResolveInput) {
      await delay(delayMs)
      const session = sessions.get(input.sessionId)
      if (!session) throw serviceError('SESSION_EXPIRED', 'Session expired.', false)

      const currentQuestion = pancreasQuestions[session.step]
      if (!currentQuestion || input.answer.questionId !== currentQuestion.id) {
        throw serviceError('VALIDATION_ERROR', 'Answer does not match the current question.', false)
      }

      session.answers.push(input.answer)
      session.step += 1
      if (session.step < pancreasQuestions.length) {
        return clarificationResponse(input.sessionId, session.step, session.answers)
      }
      return readyResponse(input.sessionId, session.answers)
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
          { key: 'recip_ref_reg', label: 'Patient ID', dataType: 'text' },
          { key: 'allc_region', label: 'Allocation region', dataType: 'text' },
          { key: 'med_urgency', label: 'Urgency status', dataType: 'text' },
          { key: 'hla_mis_count', label: 'HLA mismatch count', dataType: 'integer' },
          { key: 'allocation_rank', label: 'Allocation rank', dataType: 'integer' },
        ],
        rows: PANCREAS_RESULT_ROWS,
        rowCount: PANCREAS_RESULT_ROWS.length,
        truncated: false,
        executionMs: 48,
      } satisfies QueryExecution
    },
  }
}

function clarificationResponse(
  sessionId: string,
  step: number,
  answers: ClarificationAnswer[] = [],
): TurnResponse {
  const question = pancreasQuestions[step]!
  const intentionTree = normalizeIntentionTree(
    buildPancreasSnapshot(step, answers),
    'needs_clarification',
    question.id,
  )
  return {
    sessionId,
    status: 'needs_clarification',
    questions: [question],
    intentionTree,
    rewrittenQuery: PANCREAS_QUERY,
  }
}

function readyResponse(sessionId: string, answers: ClarificationAnswer[]): TurnResponse {
  return {
    sessionId,
    status: 'ready',
    questions: [],
    intentionTree: normalizeIntentionTree(
      buildPancreasSnapshot(pancreasQuestions.length, answers),
      'ready',
    ),
    rewrittenQuery: PANCREAS_QUERY,
    sql: PANCREAS_GT_SQL,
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
