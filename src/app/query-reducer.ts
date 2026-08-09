import type {
  ClarificationAnswer,
  ClarificationOption,
  ClarificationQuestion,
  IntentionTreeSnapshot,
  QueryExecution,
  TurnResponse,
} from '../services/nl2sql/types'

export interface SubmittedQuery {
  databaseId: string
  dialect: string
  query: string
}

export interface ClarificationRecord {
  question: ClarificationQuestion
  answer: ClarificationAnswer
}

export interface QueryState {
  status:
    | 'idle'
    | 'analyzing'
    | 'clarifying'
    | 'resolving'
    | 'executing'
    | 'success'
    | 'blocked'
    | 'error'
  submitted?: SubmittedQuery
  sessionId?: string
  currentQuestion?: ClarificationQuestion
  history: ClarificationRecord[]
  intentionTree?: IntentionTreeSnapshot
  pendingSubmission?: ClarificationRecord
  rewrittenQuery?: string
  sql?: string
  execution?: QueryExecution
  error?: {
    stage: 'analyze' | 'resolve' | 'execute'
    message: string
    retryable: boolean
  }
}

type QueryAction =
  | ({ type: 'submit_query' } & SubmittedQuery)
  | { type: 'analyze_success'; response: TurnResponse }
  | { type: 'submit_answer'; answer: ClarificationAnswer }
  | { type: 'resolve_success'; response: TurnResponse }
  | { type: 'execute_success'; execution: QueryExecution }
  | { type: 'execute_blocked'; message: string }
  | {
      type: 'request_failed'
      stage: 'analyze' | 'resolve' | 'execute'
      message: string
      retryable: boolean
    }
  | { type: 'new_query' }

export function createInitialQueryState(): QueryState {
  return {
    status: 'idle',
    history: [],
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
      }
    case 'analyze_success':
    case 'resolve_success':
      return applyTurnResponse(state, action.response)
    case 'submit_answer':
      if (!state.currentQuestion || !state.sessionId) return state
      return {
        ...state,
        status: 'resolving',
        error: undefined,
        pendingSubmission: {
          question: state.currentQuestion,
          answer: action.answer,
        },
      }
    case 'execute_success':
      return {
        ...state,
        status: 'success',
        execution: action.execution,
      }
    case 'execute_blocked':
      return {
        ...state,
        status: 'blocked',
        error: {
          stage: 'execute',
          message: action.message,
          retryable: false,
        },
      }
    case 'request_failed':
      return {
        ...state,
        status:
          action.stage === 'resolve' && state.currentQuestion ? 'clarifying' : 'error',
        error: {
          stage: action.stage,
          message: action.message,
          retryable: action.retryable,
        },
      }
    case 'new_query':
      return createInitialQueryState()
  }
}

function applyTurnResponse(state: QueryState, response: TurnResponse): QueryState {
  if (
    state.intentionTree &&
    response.intentionTree.revision <= state.intentionTree.revision
  ) {
    return {
      ...state,
      status: state.currentQuestion ? 'clarifying' : state.status,
      error: {
        stage: 'resolve',
        message: 'The service returned an outdated clarification turn. Your current answer was preserved.',
        retryable: true,
      },
    }
  }

  const history = state.pendingSubmission
    ? [...state.history, state.pendingSubmission]
    : state.history

  if (response.status === 'needs_clarification') {
    return {
      ...state,
      status: 'clarifying',
      sessionId: response.sessionId,
      currentQuestion: response.questions[0],
      history,
      intentionTree: response.intentionTree,
      pendingSubmission: undefined,
      error: undefined,
      rewrittenQuery: response.rewrittenQuery ?? state.rewrittenQuery,
    }
  }

  return {
    ...state,
    status: 'executing',
    sessionId: response.sessionId,
    currentQuestion: undefined,
    history,
    intentionTree: response.intentionTree,
    pendingSubmission: undefined,
    error: undefined,
    rewrittenQuery: response.rewrittenQuery ?? state.rewrittenQuery,
    sql: response.sql,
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
