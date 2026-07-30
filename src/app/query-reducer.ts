import type {
  ClarificationAnswer,
  ClarificationQuestion,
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
        history: [
          ...state.history,
          {
            question: state.currentQuestion,
            answer: action.answer,
          },
        ],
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
        status: 'error',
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
  if (response.status === 'needs_clarification') {
    return {
      ...state,
      status: 'clarifying',
      sessionId: response.sessionId,
      currentQuestion: response.questions[0],
      rewrittenQuery: response.rewrittenQuery ?? state.rewrittenQuery,
    }
  }

  return {
    ...state,
    status: 'executing',
    sessionId: response.sessionId,
    currentQuestion: undefined,
    rewrittenQuery: response.rewrittenQuery ?? state.rewrittenQuery,
    sql: response.sql,
  }
}

export function serializeAnswer(
  question: ClarificationQuestion,
  selectedValue: string,
  textValue: string,
): ClarificationAnswer {
  if (question.type === 'text') {
    return {
      questionId: question.id,
      source: 'text',
      value: textValue.trim(),
    }
  }

  if (selectedValue === '__other__') {
    return {
      questionId: question.id,
      source: 'other',
      value: textValue.trim(),
    }
  }

  const option = question.options.find((item) => item.id === selectedValue)
  return {
    questionId: question.id,
    source: 'option',
    optionId: option?.id ?? selectedValue,
    value: option?.value ?? selectedValue,
  }
}
