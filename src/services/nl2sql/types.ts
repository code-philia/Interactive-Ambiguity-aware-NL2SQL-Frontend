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

export type ClarificationQuestionType =
  | 'single_choice'
  | 'multi_choice'
  | 'text'
  | 'ranking'
  | 'grouping'

export interface ClarificationOption {
  id: string
  label: string
  value: string
  description?: string
  backendIndex: number
  kind: 'real' | 'missing_option' | 'bad_question'
}

export type ClarificationQuestion =
  | {
      id: string
      type: 'single_choice'
      prompt: string
      description?: string
      options: ClarificationOption[]
      escapeOptions: ClarificationOption[]
      required: boolean
    }
  | {
      id: string
      type: 'multi_choice'
      prompt: string
      description?: string
      options: ClarificationOption[]
      escapeOptions: ClarificationOption[]
      required: boolean
    }
  | {
      id: string
      type: 'text'
      prompt: string
      description?: string
      placeholder?: string
      required: boolean
      maxWords: number
    }
  | {
      id: string
      type: 'ranking'
      prompt: string
      description?: string
      options: ClarificationOption[]
      escapeOptions: ClarificationOption[]
      required: boolean
    }
  | {
      id: string
      type: 'grouping'
      prompt: string
      description?: string
      options: ClarificationOption[]
      escapeOptions: ClarificationOption[]
      required: boolean
      initialGroups: string[]
    }

export type ClarificationAnswer =
  | {
      questionId: string
      source: 'choice'
      selectedOptionIds: string[]
      selectedIndices: number[]
      value: string
    }
  | {
      questionId: string
      source: 'text'
      value: string
    }
  | {
      questionId: string
      source: 'ranking'
      orderOptionIds: string[]
      order: number[]
      escapeOptionId?: string
      value: string
    }
  | {
      questionId: string
      source: 'grouping'
      groups: Record<string, string[]>
      backendGroups: Record<string, number[]>
      escapeOptionId?: string
      value: string
    }

export interface ResolveInput {
  sessionId: string
  answer: ClarificationAnswer
}

export interface IntentionTreeSnapshot {
  revision: number
  nodes: IntentionTreeNode[]
  edges: IntentionTreeEdge[]
}

export type IntentionTreeNode =
  | {
      id: string
      kind: 'intention'
      parentId?: string
      label: string
      order: number
    }
  | {
      id: string
      kind: 'question'
      parentId: string
      questionId: string
      prompt: string
      state: 'answering' | 'answered'
      order: number
      sqlSnippet?: string
    }

export interface IntentionTreeEdge {
  id: string
  source: string
  target: string
  order: number
}

export type TurnResponse =
  | {
      sessionId: string
      status: 'needs_clarification'
      questions: ClarificationQuestion[]
      intentionTree: IntentionTreeSnapshot
      rewrittenQuery?: string
    }
  | {
      sessionId: string
      status: 'ready'
      questions: []
      intentionTree: IntentionTreeSnapshot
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
