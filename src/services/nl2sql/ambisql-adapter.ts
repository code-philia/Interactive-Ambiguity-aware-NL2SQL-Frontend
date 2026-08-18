import type {
  ClarificationQuestion,
  ServiceError,
} from './types'
import { mapQaProtocolQuestion } from './qa-protocol-adapter'
import { normalizeIntentionTree } from './intention-tree-adapter'

interface AmbiSqlAnalyzeResponse {
  session_id?: string
  is_clarified?: string | boolean
  ambiguities?: Array<{
    id?: string
    question?: string
    prompt?: string
    question_type?: 'choice' | 'fill_in' | 'ranking' | 'grouping'
    multi?: boolean
    options?: Array<string | { id?: string; label?: string; value?: string }>
  }>
  sql_statement?: string
  sql_statement_final?: string
  rewritten_question?: string
}

export function mapAmbiSqlAnalyzeResponse(
  response: AmbiSqlAnalyzeResponse,
  rawIntentionTree: unknown,
): LegacyTurnResponse {
  const sessionId = response.session_id ?? 'unknown-session'
  const isClarified =
    response.is_clarified === true || String(response.is_clarified).toLowerCase() === 'true'

  if (isClarified) {
    return {
      sessionId,
      status: 'ready',
      questions: [],
      intentionTree: normalizeIntentionTree(rawIntentionTree, 'ready'),
      sql: response.sql_statement_final ?? response.sql_statement ?? '',
      rewrittenQuery: response.rewritten_question,
    }
  }

  const questions = (response.ambiguities ?? []).map(mapAmbiguity)
  if (questions.length !== 1) {
    throw {
      code: 'VALIDATION_ERROR',
      message: 'The frontend requires exactly one current clarification question.',
      retryable: true,
    } satisfies ServiceError
  }

  return {
    sessionId,
    status: 'needs_clarification',
    questions,
    intentionTree: normalizeIntentionTree(
      rawIntentionTree,
      'needs_clarification',
      questions[0]!.id,
    ),
    rewrittenQuery: response.rewritten_question,
  }
}

type LegacyTurnResponse =
  | {
      sessionId: string
      status: 'needs_clarification'
      questions: ClarificationQuestion[]
      intentionTree: ReturnType<typeof normalizeIntentionTree>
      rewrittenQuery?: string
    }
  | {
      sessionId: string
      status: 'ready'
      questions: []
      intentionTree: ReturnType<typeof normalizeIntentionTree>
      sql: string
      rewrittenQuery?: string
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
  return mapQaProtocolQuestion(
    {
      question_type: ambiguity.question_type ?? 'choice',
      text: ambiguity.question ?? ambiguity.prompt ?? 'Please clarify the query.',
      multi: ambiguity.multi,
      options: (ambiguity.options ?? []).map((option) =>
        typeof option === 'string'
          ? option
          : option.label ?? option.value ?? option.id ?? 'Option',
      ),
    },
    ambiguity.id ?? 'ambiguity',
  )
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
