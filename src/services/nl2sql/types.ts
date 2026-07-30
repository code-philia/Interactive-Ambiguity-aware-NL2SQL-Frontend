export interface DatabaseOption {
  id: string
  name: string
  dialects: string[]
  schema: Array<{
    table: string
    columns: Array<{
      name: string
      dataType?: string
      description?: string
    }>
  }>
}

export interface AnalyzeInput {
  databaseId: string
  dialect: string
  query: string
  sessionId?: string
}

export type ClarificationQuestion =
  | {
      id: string
      type: 'single_choice'
      prompt: string
      description?: string
      options: Array<{
        id: string
        label: string
        value: string
        description?: string
      }>
      allowOther: boolean
      required: boolean
    }
  | {
      id: string
      type: 'text'
      prompt: string
      description?: string
      placeholder?: string
      required: boolean
    }

export type ClarificationAnswer =
  | {
      questionId: string
      source: 'option'
      optionId: string
      value: string
    }
  | {
      questionId: string
      source: 'text' | 'other'
      value: string
    }

export interface ResolveInput {
  sessionId: string
  answer: ClarificationAnswer
}

export type TurnResponse =
  | {
      sessionId: string
      status: 'needs_clarification'
      questions: ClarificationQuestion[]
      rewrittenQuery?: string
    }
  | {
      sessionId: string
      status: 'ready'
      questions: []
      rewrittenQuery?: string
      sql: string
    }

export interface ExecuteInput {
  sessionId: string
  sql: string
}

export interface QueryExecution {
  columns: Array<{
    key: string
    label: string
    dataType?: string
  }>
  rows: Array<Record<string, unknown>>
  rowCount: number
  truncated: boolean
  executionMs?: number
}

export interface ServiceError {
  code:
    | 'NETWORK_ERROR'
    | 'SESSION_EXPIRED'
    | 'VALIDATION_ERROR'
    | 'READ_ONLY_VIOLATION'
    | 'EXECUTION_ERROR'
    | 'UNKNOWN_ERROR'
  message: string
  retryable: boolean
}

export interface Nl2SqlService {
  listDatabases(): Promise<DatabaseOption[]>
  analyze(input: AnalyzeInput): Promise<TurnResponse>
  resolve(input: ResolveInput): Promise<TurnResponse>
  executeReadonly(input: ExecuteInput): Promise<QueryExecution>
}
