import {
  PANCREAS_GT_SQL,
  PANCREAS_RESULT_ROWS,
  buildPancreasSnapshot,
  pancreasQuestions,
} from '../../mocks/pancreas-intention-tree'
import {
  PANCREAS_RESULT_COLUMNS,
  buildCommittedProjection,
  buildSpeculativeProjection,
  type ProjectionFixture,
} from '../../mocks/pancreas-projections'
import { databaseCatalog } from '../../mocks/catalog'
import { normalizeIntentionTree } from './intention-tree-adapter'
import {
  adaptProjection,
  adaptResultPage,
  adaptSessionTurnResponse,
  adaptSpeculateResponse,
} from './projection-adapter'
import type {
  AnalyzeInput,
  ClarificationAnswer,
  ClarificationRecord,
  ClarificationQuestion,
  ExecuteInput,
  Nl2SqlService,
  QueryExecution,
  ResolveInput,
  ResultPageInput,
  ServiceError,
  SessionTurnResponse,
  SpeculateInput,
  SpeculationDraft,
  UndoInput,
} from './types'

interface MockServiceOptions {
  delayMs?: number
}

interface SessionRecord {
  revision: number
  step: number
  answers: ClarificationAnswer[]
  committedResultSetId: string
  speculativeResultSetId?: string
}

interface RegisteredResultSet {
  sessionId: string
  pagesByCursor: Map<string, ReturnType<typeof adaptResultPage>>
}

let nextSessionId = 1
let nextSpeculationId = 1

export function createMockNl2SqlService(
  options: MockServiceOptions = {},
): Nl2SqlService {
  const delayMs = options.delayMs ?? 250
  const sessions = new Map<string, SessionRecord>()
  const resultSets = new Map<string, RegisteredResultSet>()

  function registerFixture(sessionId: string, fixture: ProjectionFixture) {
    const projection = adaptProjection(fixture.projection)
    resultSets.set(projection.result.resultSetId, {
      sessionId,
      pagesByCursor: new Map(
        [...fixture.pagesByCursor].map(([cursor, page]) => [
          cursor,
          adaptResultPage(page, projection.result.columns),
        ]),
      ),
    })
    return projection
  }

  function invalidateResultSet(resultSetId?: string) {
    if (resultSetId) resultSets.delete(resultSetId)
  }

  function replaceCommittedProjection(sessionId: string, session: SessionRecord) {
    invalidateResultSet(session.committedResultSetId)
    invalidateResultSet(session.speculativeResultSetId)
    session.speculativeResultSetId = undefined
    const resultSetId = `${sessionId}-revision-${session.revision}-committed`
    session.committedResultSetId = resultSetId
    return registerFixture(
      sessionId,
      buildCommittedProjection(resultSetId, session.step),
    )
  }

  return {
    async listDatabases() {
      await delay(delayMs)
      return databaseCatalog
    },
    async importDatabase(_input, signal?: AbortSignal) {
      await delay(delayMs, signal)
      throw databaseManagementUnavailable()
    },
    async getImportJob(_input, signal?: AbortSignal) {
      await delay(delayMs, signal)
      throw databaseManagementUnavailable()
    },
    async connectDatabase(_input, signal?: AbortSignal) {
      await delay(delayMs, signal)
      throw databaseManagementUnavailable()
    },
    async getConnectionJob(_input, signal?: AbortSignal) {
      await delay(delayMs, signal)
      throw databaseManagementUnavailable()
    },
    async removeDatabase(_input, signal?: AbortSignal) {
      await delay(delayMs, signal)
      throw databaseManagementUnavailable()
    },
    async analyze(_input: AnalyzeInput, signal?: AbortSignal) {
      await delay(delayMs, signal)
      const sessionId = `mock-${nextSessionId++}`
      const session: SessionRecord = {
        revision: 0,
        step: 0,
        answers: [],
        committedResultSetId: `${sessionId}-revision-0-committed`,
      }
      sessions.set(sessionId, session)
      const response = buildSessionResponse(
        sessionId,
        session,
        registerFixture(
          sessionId,
          buildCommittedProjection(session.committedResultSetId, 0),
        ),
      )
      return adaptSessionTurnResponse(response)
    },
    async speculate(input: SpeculateInput, signal?: AbortSignal) {
      await delay(delayMs, signal)
      const session = requireSession(sessions, input.sessionId)
      if (input.baseRevision !== session.revision) {
        throw serviceError('STALE_REVISION', 'The committed session changed before preview.', true)
      }
      const question = pancreasQuestions[session.step]
      if (!question || question.id !== input.questionId || !draftMatches(question, input.draft)) {
        throw serviceError('VALIDATION_ERROR', 'Preview draft does not match the current question.', false)
      }

      invalidateResultSet(session.speculativeResultSetId)
      const speculationId = `speculation-${nextSpeculationId++}`
      const resultSetId = `${input.sessionId}-${speculationId}`
      const fixture = buildSpeculativeProjection(
        resultSetId,
        session.step,
        input.questionId,
        input.draft,
      )
      if (!fixture) {
        session.speculativeResultSetId = undefined
        throw serviceError(
          'SPECULATION_UNAVAILABLE',
          'Preview unavailable in this mock. You can still submit this answer.',
          true,
        )
      }

      session.speculativeResultSetId = resultSetId
      return adaptSpeculateResponse({
        sessionId: input.sessionId,
        baseRevision: input.baseRevision,
        questionId: input.questionId,
        clientRequestId: input.clientRequestId,
        speculationId,
        projection: registerFixture(input.sessionId, fixture),
      })
    },
    async getResultPage(input: ResultPageInput, signal?: AbortSignal) {
      await delay(delayMs, signal)
      const session = requireSession(sessions, input.sessionId)
      const isActive = input.resultSetId === session.committedResultSetId
        || input.resultSetId === session.speculativeResultSetId
      const registered = resultSets.get(input.resultSetId)
      const page = registered?.pagesByCursor.get(input.cursor)
      if (!isActive || !registered || registered.sessionId !== input.sessionId || !page) {
        throw serviceError(
          'RESULT_PAGE_EXPIRED',
          'This result page belongs to an expired projection.',
          false,
        )
      }
      return adaptResultPage(page, PANCREAS_RESULT_COLUMNS)
    },
    async resolve(input: ResolveInput, signal?: AbortSignal) {
      await delay(delayMs, signal)
      const session = requireSession(sessions, input.sessionId)
      if (input.expectedRevision !== session.revision) {
        throw serviceError('STALE_REVISION', 'The session changed before this answer arrived.', true)
      }
      const currentQuestion = pancreasQuestions[session.step]
      if (!currentQuestion || input.answer.questionId !== currentQuestion.id) {
        throw serviceError('VALIDATION_ERROR', 'Answer does not match the current question.', false)
      }

      session.answers.push(input.answer)
      session.step += 1
      session.revision += 1
      return adaptSessionTurnResponse(
        buildSessionResponse(
          input.sessionId,
          session,
          replaceCommittedProjection(input.sessionId, session),
        ),
      )
    },
    async undoLast(input: UndoInput, signal?: AbortSignal) {
      await delay(delayMs, signal)
      const session = requireSession(sessions, input.sessionId)
      if (input.expectedRevision !== session.revision) {
        throw serviceError('STALE_REVISION', 'The session changed before Undo arrived.', true)
      }
      if (session.answers.length === 0) {
        throw serviceError('UNDO_NOT_AVAILABLE', 'There is no committed answer to undo.', false)
      }

      session.answers.pop()
      session.step -= 1
      session.revision += 1
      return adaptSessionTurnResponse(
        buildSessionResponse(
          input.sessionId,
          session,
          replaceCommittedProjection(input.sessionId, session),
        ),
      )
    },
    async executeReadonly(input: ExecuteInput, signal?: AbortSignal) {
      await delay(delayMs, signal)
      if (/^\s*(delete|update|insert|drop|alter|create|truncate)\b/i.test(input.sql)) {
        throw serviceError(
          'READ_ONLY_VIOLATION',
          'The backend rejected this SQL because it is not read-only.',
          false,
        )
      }

      return {
        columns: PANCREAS_RESULT_COLUMNS,
        rows: PANCREAS_RESULT_ROWS,
        rowCount: 5,
        truncated: false,
        executionMs: 48,
      } satisfies QueryExecution
    },
  }
}

function buildSessionResponse(
  sessionId: string,
  session: SessionRecord,
  committedProjection: ReturnType<typeof adaptProjection>,
): SessionTurnResponse {
  const history: ClarificationRecord[] = session.answers.map((answer, index) => ({
    question: pancreasQuestions[index]!,
    answer,
  }))
  const complete = session.step >= pancreasQuestions.length
  const rawSnapshot = buildPancreasSnapshot(session.step, session.answers)
  const intentionTree = normalizeIntentionTree(
    { ...rawSnapshot, revision: session.revision },
    complete ? 'ready' : 'needs_clarification',
    complete ? undefined : pancreasQuestions[session.step]!.id,
  )
  const common = {
    sessionId,
    revision: session.revision,
    history,
    intentionTree,
    committedProjection,
    canUndo: history.length > 0,
  }
  return complete
    ? { ...common, status: 'ready' }
    : {
        ...common,
        status: 'needs_clarification',
        currentQuestion: pancreasQuestions[session.step]!,
      }
}

function requireSession(sessions: Map<string, SessionRecord>, sessionId: string) {
  const session = sessions.get(sessionId)
  if (!session) throw serviceError('SESSION_EXPIRED', 'Session expired.', false)
  return session
}

function draftMatches(question: ClarificationQuestion, draft: SpeculationDraft) {
  if (question.type === 'single_choice' || question.type === 'multi_choice') {
    return draft.type === 'choice'
  }
  return draft.type === question.type
}

function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Request aborted', 'AbortError'))
      return
    }
    const timer = globalThis.setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      globalThis.clearTimeout(timer)
      reject(new DOMException('Request aborted', 'AbortError'))
    }, { once: true })
  })
}

function serviceError(
  code: ServiceError['code'],
  message: string,
  retryable: boolean,
): ServiceError {
  return { code, message, retryable }
}

function databaseManagementUnavailable() {
  return serviceError(
    'UNKNOWN_ERROR',
    'Database onboarding is reserved for the HTTP backend and is not part of the motivating example mock.',
    false,
  )
}

export { PANCREAS_GT_SQL }
