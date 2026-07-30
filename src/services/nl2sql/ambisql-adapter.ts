import type {
  ClarificationQuestion,
  ServiceError,
  TurnResponse,
} from './types'

interface AmbiSqlAnalyzeResponse {
  session_id?: string
  is_clarified?: string | boolean
  ambiguities?: Array<{
    id?: string
    question?: string
    prompt?: string
    options?: Array<string | { id?: string; label?: string; value?: string }>
  }>
  sql_statement?: string
  sql_statement_final?: string
  rewritten_question?: string
}

export function mapAmbiSqlAnalyzeResponse(
  response: AmbiSqlAnalyzeResponse,
): TurnResponse {
  const sessionId = response.session_id ?? 'unknown-session'
  const isClarified =
    response.is_clarified === true || String(response.is_clarified).toLowerCase() === 'true'

  if (isClarified) {
    return {
      sessionId,
      status: 'ready',
      questions: [],
      sql: response.sql_statement_final ?? response.sql_statement ?? '',
      rewrittenQuery: response.rewritten_question,
    }
  }

  return {
    sessionId,
    status: 'needs_clarification',
    questions: (response.ambiguities ?? []).map(mapAmbiguity),
    rewrittenQuery: response.rewritten_question,
  }
}

export function mapServiceError(error: unknown): ServiceError {
  if (error instanceof TypeError) {
    return {
      code: 'NETWORK_ERROR',
      message: 'Could not reach the NL2SQL service.',
      retryable: true,
    }
  }

  if (hasStatus(error, 410)) {
    return {
      code: 'SESSION_EXPIRED',
      message: error.message,
      retryable: false,
    }
  }

  if (hasStatus(error, 400)) {
    return {
      code: 'VALIDATION_ERROR',
      message: error.message,
      retryable: false,
    }
  }

  return {
    code: 'UNKNOWN_ERROR',
    message: error instanceof Error ? error.message : 'Unexpected service error.',
    retryable: true,
  }
}

function mapAmbiguity(
  ambiguity: NonNullable<AmbiSqlAnalyzeResponse['ambiguities']>[number],
): ClarificationQuestion {
  return {
    id: ambiguity.id ?? 'ambiguity',
    type: 'single_choice',
    prompt: ambiguity.question ?? ambiguity.prompt ?? 'Please clarify the query.',
    options: (ambiguity.options ?? []).map((option, index) => {
      if (typeof option === 'string') {
        return {
          id: option.toLowerCase().replace(/\W+/g, '_') || `option_${index + 1}`,
          label: option,
          value: option,
        }
      }
      return {
        id: option.id ?? `option_${index + 1}`,
        label: option.label ?? option.value ?? `Option ${index + 1}`,
        value: option.value ?? option.label ?? `option_${index + 1}`,
      }
    }),
    allowOther: true,
    required: true,
  }
}

function hasStatus(error: unknown, status: number): error is { status: number; message: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    'message' in error &&
    error.status === status &&
    typeof error.message === 'string'
  )
}
