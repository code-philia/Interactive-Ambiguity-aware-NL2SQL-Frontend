import type {
  ClarificationAnswer,
  ClarificationOption,
  ClarificationQuestion,
  ClarificationRecord,
  IntentionTreeSnapshot,
  ProjectionBundle,
  ServiceError,
  SessionTurnResponse,
  SpeculateResponse,
} from '../services/nl2sql/types'

export type { ClarificationRecord } from '../services/nl2sql/types'

export interface SubmittedQuery {
  databaseId: string
  dialect: string
  query: string
}

export interface QueryError {
  stage: 'analyze' | 'resolve' | 'undo'
  code: ServiceError['code']
  message: string
  retryable: boolean
}

export interface SpeculationState {
  requestId: number
  clientRequestId: string
  sessionId: string
  baseRevision: number
  questionId: string
  draftFingerprint: string
  status: 'debouncing' | 'loading' | 'success' | 'error'
  speculationId?: string
  projection?: ProjectionBundle
  error?: Pick<ServiceError, 'code' | 'message' | 'retryable'>
}

export interface QueryState {
  status:
    | 'idle'
    | 'analyzing'
    | 'clarifying'
    | 'resolving'
    | 'undoing'
    | 'ready'
    | 'error'
  submitted?: SubmittedQuery
  sessionId?: string
  revision?: number
  currentQuestion?: ClarificationQuestion
  history: ClarificationRecord[]
  intentionTree?: IntentionTreeSnapshot
  committedProjection?: ProjectionBundle
  speculation?: SpeculationState
  pendingSubmission?: ClarificationRecord
  canUndo: boolean
  error?: QueryError
}

export type QueryAction =
  | ({ type: 'submit_query' } & SubmittedQuery)
  | { type: 'analyze_success'; response: SessionTurnResponse }
  | {
      type: 'speculate_debouncing' | 'speculate_started'
      requestId: number
      clientRequestId: string
      sessionId: string
      baseRevision: number
      questionId: string
      draftFingerprint: string
    }
  | {
      type: 'speculate_success'
      requestId: number
      draftFingerprint: string
      response: SpeculateResponse
    }
  | {
      type: 'speculate_failed'
      requestId: number
      draftFingerprint: string
      error: Pick<ServiceError, 'code' | 'message' | 'retryable'>
    }
  | { type: 'clear_speculation' }
  | { type: 'submit_answer'; answer: ClarificationAnswer }
  | { type: 'resolve_success'; response: SessionTurnResponse }
  | { type: 'undo_started' }
  | { type: 'undo_success'; response: SessionTurnResponse }
  | {
      type: 'request_failed'
      stage: 'analyze' | 'resolve' | 'undo'
      error: Pick<ServiceError, 'code' | 'message' | 'retryable'>
    }
  | { type: 'new_query' }

export function createInitialQueryState(): QueryState {
  return {
    status: 'idle',
    history: [],
    canUndo: false,
  }
}

export function queryReducer(state: QueryState, action: QueryAction): QueryState {
  switch (action.type) {
    case 'submit_query':
      return {
        status: 'analyzing',
        submitted: {
          databaseId: action.databaseId,
          dialect: action.dialect,
          query: action.query,
        },
        history: [],
        canUndo: false,
      }
    case 'analyze_success':
      return applySessionTurn(state, action.response, 'analyze')
    case 'speculate_debouncing':
    case 'speculate_started':
      if (
        state.status !== 'clarifying'
        || state.sessionId !== action.sessionId
        || state.revision !== action.baseRevision
        || state.currentQuestion?.id !== action.questionId
      ) return state
      return {
        ...state,
        speculation: {
          requestId: action.requestId,
          clientRequestId: action.clientRequestId,
          sessionId: action.sessionId,
          baseRevision: action.baseRevision,
          questionId: action.questionId,
          draftFingerprint: action.draftFingerprint,
          status: action.type === 'speculate_started' ? 'loading' : 'debouncing',
        },
      }
    case 'speculate_success': {
      const speculation = state.speculation
      if (
        state.status !== 'clarifying'
        || !speculation
        || speculation.requestId !== action.requestId
        || speculation.draftFingerprint !== action.draftFingerprint
        || speculation.sessionId !== state.sessionId
        || speculation.baseRevision !== state.revision
        || speculation.questionId !== state.currentQuestion?.id
        || action.response.clientRequestId !== speculation.clientRequestId
        || action.response.sessionId !== speculation.sessionId
        || action.response.baseRevision !== speculation.baseRevision
        || action.response.questionId !== speculation.questionId
      ) return state
      return {
        ...state,
        speculation: {
          ...speculation,
          status: 'success',
          speculationId: action.response.speculationId,
          projection: action.response.projection,
        },
      }
    }
    case 'speculate_failed': {
      const speculation = state.speculation
      if (
        state.status !== 'clarifying'
        || !speculation
        || speculation.requestId !== action.requestId
        || speculation.draftFingerprint !== action.draftFingerprint
      ) return state
      return {
        ...state,
        speculation: {
          ...speculation,
          status: 'error',
          error: action.error,
        },
      }
    }
    case 'clear_speculation':
      return state.speculation ? { ...state, speculation: undefined } : state
    case 'submit_answer':
      if (!state.currentQuestion || !state.sessionId || state.revision === undefined) return state
      return {
        ...state,
        status: 'resolving',
        error: undefined,
        pendingSubmission: {
          question: state.currentQuestion,
          answer: action.answer,
        },
      }
    case 'resolve_success':
      return applySessionTurn(state, action.response, 'resolve')
    case 'undo_started':
      if (!state.sessionId || state.revision === undefined || !state.canUndo) return state
      return {
        ...state,
        status: 'undoing',
        speculation: undefined,
        pendingSubmission: undefined,
        error: undefined,
      }
    case 'undo_success':
      return applySessionTurn(state, action.response, 'undo')
    case 'request_failed':
      return {
        ...state,
        status: action.stage === 'analyze'
          ? 'error'
          : state.currentQuestion
            ? 'clarifying'
            : 'ready',
        error: {
          stage: action.stage,
          ...action.error,
        },
      }
    case 'new_query':
      return createInitialQueryState()
  }
}

function applySessionTurn(
  state: QueryState,
  response: SessionTurnResponse,
  stage: 'analyze' | 'resolve' | 'undo',
): QueryState {
  const isMutation = stage !== 'analyze'
  if (
    isMutation
    && (
      response.sessionId !== state.sessionId
      || state.revision === undefined
      || response.revision <= state.revision
    )
  ) {
    return {
      ...state,
      status: state.currentQuestion ? 'clarifying' : 'ready',
      error: {
        stage,
        code: 'STALE_REVISION',
        message: 'The service returned an outdated session view. The current state was preserved.',
        retryable: true,
      },
    }
  }

  return {
    ...state,
    status: response.status === 'needs_clarification' ? 'clarifying' : 'ready',
    sessionId: response.sessionId,
    revision: response.revision,
    currentQuestion: response.currentQuestion,
    history: response.history,
    intentionTree: response.intentionTree,
    committedProjection: response.committedProjection,
    speculation: undefined,
    pendingSubmission: undefined,
    canUndo: response.canUndo,
    error: undefined,
  }
}

export function serializeAnswer(
  question: ClarificationQuestion,
  payload:
    | { selectedOptionIds: string[] }
    | { textValue: string }
    | { orderOptionIds: string[]; escapeOptionId?: string }
    | { groups: Record<string, string[]>; escapeOptionId?: string },
): ClarificationAnswer {
  if (question.type === 'text') {
    const textValue = 'textValue' in payload ? payload.textValue : ''
    return {
      questionId: question.id,
      source: 'text',
      value: textValue.trim(),
    }
  }

  if (question.type === 'ranking') {
    const orderOptionIds = 'orderOptionIds' in payload ? payload.orderOptionIds : []
    const escapeOptionId = 'escapeOptionId' in payload ? payload.escapeOptionId : undefined
    const order = orderOptionIds
      .map((optionId) => question.options.find((option) => option.id === optionId)?.backendIndex)
      .filter((index): index is number => typeof index === 'number')
    const escapeIndex = question.escapeOptions.find((option) => option.id === escapeOptionId)
      ?.backendIndex

    return {
      questionId: question.id,
      source: 'ranking',
      orderOptionIds,
      order: escapeIndex === undefined ? order : [...order, escapeIndex],
      ...(escapeOptionId ? { escapeOptionId } : {}),
      value: orderOptionIds
        .map((optionId) => question.options.find((option) => option.id === optionId)?.label)
        .filter(Boolean)
        .join(' > '),
    }
  }

  if (question.type === 'grouping') {
    const groups = 'groups' in payload ? payload.groups : {}
    const escapeOptionId = 'escapeOptionId' in payload ? payload.escapeOptionId : undefined
    const backendGroups = Object.fromEntries(
      Object.entries(groups).map(([group, optionIds]) => [
        group,
        optionIds
          .map((optionId) => question.options.find((option) => option.id === optionId)?.backendIndex)
          .filter((index): index is number => typeof index === 'number'),
      ]),
    )
    return {
      questionId: question.id,
      source: 'grouping',
      groups,
      backendGroups,
      ...(escapeOptionId ? { escapeOptionId } : {}),
      value: Object.entries(groups)
        .map(([group, optionIds]) => `${group}: ${optionIds.length}`)
        .join(', '),
    }
  }

  const selectedOptionIds = 'selectedOptionIds' in payload ? payload.selectedOptionIds : []
  const selectedOptions = selectedOptionIds
    .map((optionId) =>
      [...question.options, ...question.escapeOptions].find((option) => option.id === optionId),
    )
    .filter((option): option is ClarificationOption => option !== undefined)

  return {
    questionId: question.id,
    source: 'choice',
    selectedOptionIds,
    selectedIndices: selectedOptions.map((option) => option.backendIndex),
    value: selectedOptions.map((option) => option.label).join(', '),
  }
}
