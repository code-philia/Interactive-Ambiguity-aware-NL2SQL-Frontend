export type DatabaseSource = 'preconfigured' | 'import' | 'external_connection'

export type DatabaseStatus = 'initializing' | 'ready' | 'failed'

export interface DatabaseOption {
  id: string
  name: string
  dialects: string[]
  source: DatabaseSource
  status: DatabaseStatus
  createdAt?: string
  statusMessage?: string
  schema: Array<{
    table: string
    quotedName?: string
    columns: Array<{
      name: string
      quotedName?: string
      dataType?: string
      description?: string
      nullable?: boolean
      isPrimaryKey?: boolean
      references?: {
        table: string
        column: string
      }
    }>
  }>
}

export type ImportDatabaseDialect = 'PostgreSQL' | 'MySQL' | 'SQLite'

export interface ImportDatabaseInput {
  file: File
  dialect: ImportDatabaseDialect
  displayName: string
}

export type ImportJobStatus =
  | 'uploaded'
  | 'validating'
  | 'restoring'
  | 'introspecting'
  | 'ready'
  | 'failed'

export type ExternalDatabaseDialect = 'PostgreSQL' | 'MySQL'

export interface ConnectDatabaseInput {
  dialect: ExternalDatabaseDialect
  displayName: string
  host: string
  port: number
  database: string
  schema?: string
  username: string
  password: string
  tlsMode: string
}

export type ConnectionJobStatus =
  | 'validating'
  | 'connecting'
  | 'introspecting'
  | 'ready'
  | 'failed'

export interface DatabaseJobInput {
  jobId: string
}

export interface RemoveDatabaseInput {
  databaseId: string
}

export interface DatabaseSetupResult {
  id: string
  name: string
  dialect: ImportDatabaseDialect
  source: 'import' | 'external_connection'
}

export interface DatabaseSetupError {
  code: string
  message: string
}

export interface DatabaseSetupJob<Status extends string> {
  jobId: string
  status: Status
  progress?: number
  message?: string
  database?: DatabaseSetupResult
  error?: DatabaseSetupError
}

export type ImportDatabaseJob = DatabaseSetupJob<ImportJobStatus>
export type ConnectionDatabaseJob = DatabaseSetupJob<ConnectionJobStatus>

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

export interface ClarificationRecord {
  question: ClarificationQuestion
  answer: ClarificationAnswer
}

export type SpeculationDraft =
  | { type: 'choice'; selectedOptionIds: string[] }
  | { type: 'text'; value: string }
  | {
      type: 'ranking'
      status: 'modified' | 'explicitly_accepted'
      orderOptionIds: string[]
      escapeOptionId?: string
    }
  | {
      type: 'grouping'
      groups: Record<string, string[]>
      escapeOptionId?: string
      complete: boolean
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

export interface ResultColumn {
  key: string
  label: string
  dataType?: string
}

export interface ResultPage {
  rows: Array<Record<string, unknown>>
  nextCursor?: string
  loadedRowCount: number
}

export interface ResultSetDescriptor {
  resultSetId: string
  columns: ResultColumn[]
  firstPage: ResultPage
  totalRowCount?: number
}

export type ChartType = 'bar' | 'line' | 'scatter' | 'pie'

export interface ChartSpec {
  id: string
  type: ChartType
  title: string
  description?: string
  x?: { field: string; label: string }
  y?: Array<{ field: string; label: string }>
  category?: { field: string; label: string }
  series?: { field: string; label: string }
  values: Array<Record<string, string | number | null>>
}

export interface TextHighlightRange {
  start: number
  end: number
}

export interface ProjectionBundle {
  queryText: string
  queryTextHighlights: TextHighlightRange[]
  result: ResultSetDescriptor
  chart: ChartSpec | null
  chartUnavailableReason?: string
}

export type SessionTurnResponse =
  | {
      sessionId: string
      revision: number
      status: 'needs_clarification'
      currentQuestion: ClarificationQuestion
      history: ClarificationRecord[]
      intentionTree: IntentionTreeSnapshot
      committedProjection: ProjectionBundle
      canUndo: boolean
    }
  | {
      sessionId: string
      revision: number
      status: 'ready'
      currentQuestion?: undefined
      history: ClarificationRecord[]
      intentionTree: IntentionTreeSnapshot
      committedProjection: ProjectionBundle
      canUndo: boolean
    }

export interface SpeculateInput {
  sessionId: string
  baseRevision: number
  questionId: string
  draft: SpeculationDraft
  clientRequestId: string
}

export interface SpeculateResponse {
  sessionId: string
  baseRevision: number
  questionId: string
  clientRequestId: string
  speculationId: string
  projection: ProjectionBundle
}

export interface ResolveInput {
  sessionId: string
  expectedRevision: number
  answer: ClarificationAnswer
  basedOnSpeculationId?: string
}

export interface UndoInput {
  sessionId: string
  expectedRevision: number
}

export interface ResultPageInput {
  sessionId: string
  resultSetId: string
  cursor: string
}

export interface ExecuteInput {
  sessionId: string
  sql: string
}

export interface QueryExecution {
  columns: ResultColumn[]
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
    | 'STALE_REVISION'
    | 'SPECULATION_UNAVAILABLE'
    | 'RESULT_PAGE_EXPIRED'
    | 'UNDO_NOT_AVAILABLE'
    | 'RATE_LIMITED'
    | 'INVALID_PROJECTION'
    | 'DATABASE_JOB_NOT_FOUND'
    | 'DATABASE_NOT_FOUND'
    | 'DATABASE_IN_USE'
    | 'UNKNOWN_ERROR'
  message: string
  retryable: boolean
}

export interface Nl2SqlService {
  listDatabases(): Promise<DatabaseOption[]>
  importDatabase(input: ImportDatabaseInput, signal?: AbortSignal): Promise<ImportDatabaseJob>
  getImportJob(input: DatabaseJobInput, signal?: AbortSignal): Promise<ImportDatabaseJob>
  connectDatabase(input: ConnectDatabaseInput, signal?: AbortSignal): Promise<ConnectionDatabaseJob>
  getConnectionJob(input: DatabaseJobInput, signal?: AbortSignal): Promise<ConnectionDatabaseJob>
  removeDatabase(input: RemoveDatabaseInput, signal?: AbortSignal): Promise<void>
  analyze(input: AnalyzeInput, signal?: AbortSignal): Promise<SessionTurnResponse>
  speculate(input: SpeculateInput, signal?: AbortSignal): Promise<SpeculateResponse>
  getResultPage(input: ResultPageInput, signal?: AbortSignal): Promise<ResultPage>
  resolve(input: ResolveInput, signal?: AbortSignal): Promise<SessionTurnResponse>
  undoLast(input: UndoInput, signal?: AbortSignal): Promise<SessionTurnResponse>
  executeReadonly(input: ExecuteInput, signal?: AbortSignal): Promise<QueryExecution>
}
