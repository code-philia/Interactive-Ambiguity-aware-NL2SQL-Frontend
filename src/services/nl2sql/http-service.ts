import {
  adaptResultPage,
  adaptSessionTurnResponse,
  adaptSpeculateResponse,
} from './projection-adapter'
import type {
  AnalyzeInput,
  ConnectDatabaseInput,
  DatabaseJobInput,
  DatabaseOption,
  DatabaseSetupJob,
  ExecuteInput,
  ImportDatabaseInput,
  Nl2SqlService,
  QueryExecution,
  RemoveDatabaseInput,
  ResolveInput,
  ResultColumn,
  ResultPageInput,
  ServiceError,
  SpeculateInput,
  UndoInput,
} from './types'

export interface HttpEndpointMapping {
  listDatabases: string
  importDatabase: string
  getImportJob: string
  connectDatabase: string
  getConnectionJob: string
  removeDatabase: string
  analyze: string
  speculate: string
  getResultPage: string
  resolve: string
  undoLast: string
  executeReadonly: string
}

interface HttpServiceOptions {
  baseUrl?: string
  endpoints?: Partial<HttpEndpointMapping>
  fetchImplementation?: typeof fetch
}

const ENV_KEYS: Record<keyof HttpEndpointMapping, string> = {
  listDatabases: 'VITE_API_DATABASES_PATH',
  importDatabase: 'VITE_API_DATABASE_IMPORT_PATH',
  getImportJob: 'VITE_API_DATABASE_IMPORT_JOB_PATH',
  connectDatabase: 'VITE_API_DATABASE_CONNECTION_PATH',
  getConnectionJob: 'VITE_API_DATABASE_CONNECTION_JOB_PATH',
  removeDatabase: 'VITE_API_DATABASE_REMOVE_PATH',
  analyze: 'VITE_API_ANALYZE_PATH',
  speculate: 'VITE_API_SPECULATE_PATH',
  getResultPage: 'VITE_API_RESULT_PAGE_PATH',
  resolve: 'VITE_API_RESOLVE_PATH',
  undoLast: 'VITE_API_UNDO_PATH',
  executeReadonly: 'VITE_API_EXECUTE_READONLY_PATH',
}

export function createHttpNl2SqlService(
  options: HttpServiceOptions = {},
): Nl2SqlService {
  const baseUrl = options.baseUrl ?? envString('VITE_API_BASE_URL')
  const endpoints = Object.fromEntries(
    Object.entries(ENV_KEYS).map(([operation, envKey]) => [
      operation,
      options.endpoints?.[operation as keyof HttpEndpointMapping] ?? envString(envKey),
    ]),
  ) as Record<keyof HttpEndpointMapping, string | undefined>
  const fetcher = options.fetchImplementation ?? fetch
  const resultColumns = new Map<string, ResultColumn[]>()
  const activeResults = new Map<string, { committed: string; speculative?: string }>()

  function replaceCommittedResult(sessionId: string, resultSetId: string, columns: ResultColumn[]) {
    const previous = activeResults.get(sessionId)
    if (previous) {
      resultColumns.delete(previous.committed)
      if (previous.speculative) resultColumns.delete(previous.speculative)
    }
    activeResults.set(sessionId, { committed: resultSetId })
    resultColumns.set(resultSetId, columns)
  }

  function replaceSpeculativeResult(sessionId: string, resultSetId: string, columns: ResultColumn[]) {
    const active = activeResults.get(sessionId)
    if (active?.speculative) resultColumns.delete(active.speculative)
    if (active) activeResults.set(sessionId, { ...active, speculative: resultSetId })
    else activeResults.set(sessionId, { committed: '', speculative: resultSetId })
    resultColumns.set(resultSetId, columns)
  }

  async function call(
    operation: keyof HttpEndpointMapping,
    body: unknown,
    signal?: AbortSignal,
    method: 'DELETE' | 'GET' | 'POST' = 'POST',
    pathParameters?: Record<string, string>,
  ) {
    const endpointTemplate = endpoints[operation]
    if (!endpointTemplate) throw notConfigured(operation)
    const endpoint = interpolatePath(endpointTemplate, pathParameters)
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
    const response = await fetcher(resolveUrl(baseUrl, endpoint), {
      method,
      headers: {
        Accept: 'application/json',
        ...(!isFormData && method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(method === 'POST' ? { body: isFormData ? body : JSON.stringify(body) } : {}),
      signal,
    }).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      throw serviceError('NETWORK_ERROR', 'Could not reach the NL2SQL service.', true)
    })
    const payload = response.status === 204
      ? undefined
      : await response.json().catch(() => undefined)
    if (!response.ok) throw adaptServiceError(payload, response.status)
    return payload
  }

  return {
    async listDatabases() {
      const payload = await call('listDatabases', undefined, undefined, 'GET')
      return adaptDatabaseCatalog(payload)
    },
    async importDatabase(input: ImportDatabaseInput, signal?: AbortSignal) {
      const body = new FormData()
      body.append('file', input.file)
      body.append('dialect', input.dialect)
      body.append('displayName', input.displayName)
      return adaptDatabaseJob(
        await call('importDatabase', body, signal),
        ['uploaded', 'validating', 'restoring', 'introspecting', 'ready', 'failed'],
      )
    },
    async getImportJob(input: DatabaseJobInput, signal?: AbortSignal) {
      return adaptDatabaseJob(
        await call('getImportJob', undefined, signal, 'GET', { jobId: input.jobId }),
        ['uploaded', 'validating', 'restoring', 'introspecting', 'ready', 'failed'],
      )
    },
    async connectDatabase(input: ConnectDatabaseInput, signal?: AbortSignal) {
      return adaptDatabaseJob(
        await call('connectDatabase', input, signal),
        ['validating', 'connecting', 'introspecting', 'ready', 'failed'],
      )
    },
    async getConnectionJob(input: DatabaseJobInput, signal?: AbortSignal) {
      return adaptDatabaseJob(
        await call('getConnectionJob', undefined, signal, 'GET', { jobId: input.jobId }),
        ['validating', 'connecting', 'introspecting', 'ready', 'failed'],
      )
    },
    async removeDatabase(input: RemoveDatabaseInput, signal?: AbortSignal) {
      await call(
        'removeDatabase',
        undefined,
        signal,
        'DELETE',
        { databaseId: input.databaseId },
      )
    },
    async analyze(input: AnalyzeInput, signal?: AbortSignal) {
      const response = adaptSessionTurnResponse(await call('analyze', input, signal))
      replaceCommittedResult(
        response.sessionId,
        response.committedProjection.result.resultSetId,
        response.committedProjection.result.columns,
      )
      return response
    },
    async speculate(input: SpeculateInput, signal?: AbortSignal) {
      const response = adaptSpeculateResponse(await call('speculate', input, signal))
      replaceSpeculativeResult(
        response.sessionId,
        response.projection.result.resultSetId,
        response.projection.result.columns,
      )
      return response
    },
    async getResultPage(input: ResultPageInput, signal?: AbortSignal) {
      const columns = resultColumns.get(input.resultSetId)
      if (!columns) {
        throw serviceError(
          'RESULT_PAGE_EXPIRED',
          'This result set is no longer active in the current frontend session.',
          false,
        )
      }
      return adaptResultPage(await call('getResultPage', input, signal), columns)
    },
    async resolve(input: ResolveInput, signal?: AbortSignal) {
      const response = adaptSessionTurnResponse(await call('resolve', input, signal))
      replaceCommittedResult(
        response.sessionId,
        response.committedProjection.result.resultSetId,
        response.committedProjection.result.columns,
      )
      return response
    },
    async undoLast(input: UndoInput, signal?: AbortSignal) {
      const response = adaptSessionTurnResponse(await call('undoLast', input, signal))
      replaceCommittedResult(
        response.sessionId,
        response.committedProjection.result.resultSetId,
        response.committedProjection.result.columns,
      )
      return response
    },
    async executeReadonly(input: ExecuteInput, signal?: AbortSignal) {
      return adaptExecution(await call('executeReadonly', input, signal))
    },
  }
}

function adaptDatabaseCatalog(value: unknown): DatabaseOption[] {
  if (!Array.isArray(value)) {
    throw serviceError('VALIDATION_ERROR', 'Database catalog response must be an array.', false)
  }
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw serviceError('VALIDATION_ERROR', 'Database catalog entry must be an object.', false)
    }
    const database = entry as Partial<DatabaseOption>
    if (
      typeof database.id !== 'string'
      || !database.id.trim()
      || typeof database.name !== 'string'
      || !database.name.trim()
      || !Array.isArray(database.dialects)
      || database.dialects.length === 0
      || database.dialects.some((dialect) => typeof dialect !== 'string' || !dialect.trim())
      || !['preconfigured', 'import', 'external_connection'].includes(database.source ?? '')
      || !['initializing', 'ready', 'failed'].includes(database.status ?? '')
      || !Array.isArray(database.schema)
    ) {
      throw serviceError('VALIDATION_ERROR', 'Database catalog entry has an invalid shape.', false)
    }
  }
  return value as DatabaseOption[]
}

function adaptDatabaseJob<Status extends string>(
  value: unknown,
  allowedStatuses: readonly Status[],
): DatabaseSetupJob<Status> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw serviceError('VALIDATION_ERROR', 'Database setup job must be an object.', false)
  }
  const job = value as Record<string, unknown>
  if (
    typeof job.jobId !== 'string'
    || !job.jobId.trim()
    || typeof job.status !== 'string'
    || !allowedStatuses.includes(job.status as Status)
    || (job.progress !== undefined
      && (typeof job.progress !== 'number' || job.progress < 0 || job.progress > 100))
  ) {
    throw serviceError('VALIDATION_ERROR', 'Database setup job has an invalid shape.', false)
  }
  if (job.status === 'ready' && !isDatabaseSetupResult(job.database)) {
    throw serviceError('VALIDATION_ERROR', 'A ready database job must include database.', false)
  }
  if (job.status === 'failed' && !isDatabaseSetupError(job.error)) {
    throw serviceError('VALIDATION_ERROR', 'A failed database job must include error.', false)
  }
  return job as unknown as DatabaseSetupJob<Status>
}

function isDatabaseSetupResult(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const database = value as Record<string, unknown>
  return typeof database.id === 'string'
    && Boolean(database.id.trim())
    && typeof database.name === 'string'
    && Boolean(database.name.trim())
    && ['PostgreSQL', 'MySQL', 'SQLite'].includes(String(database.dialect))
    && ['import', 'external_connection'].includes(String(database.source))
}

function isDatabaseSetupError(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const error = value as Record<string, unknown>
  return typeof error.code === 'string'
    && Boolean(error.code.trim())
    && typeof error.message === 'string'
    && Boolean(error.message.trim())
}

function adaptExecution(value: unknown): QueryExecution {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw serviceError('VALIDATION_ERROR', 'Execution response must be an object.', false)
  }
  const execution = value as Partial<QueryExecution>
  if (
    !Array.isArray(execution.columns)
    || !Array.isArray(execution.rows)
    || typeof execution.rowCount !== 'number'
    || typeof execution.truncated !== 'boolean'
  ) {
    throw serviceError('VALIDATION_ERROR', 'Execution response has an invalid shape.', false)
  }
  return execution as QueryExecution
}

function resolveUrl(baseUrl: string | undefined, endpoint: string) {
  if (/^https?:\/\//i.test(endpoint) || !baseUrl) return endpoint
  return `${baseUrl.replace(/\/$/, '')}/${endpoint.replace(/^\//, '')}`
}

function interpolatePath(endpoint: string, parameters?: Record<string, string>) {
  return endpoint.replace(/\{(\w+)\}/g, (_placeholder, key: string) => {
    const value = parameters?.[key]
    if (value === undefined) {
      throw serviceError('UNKNOWN_ERROR', `Missing path parameter ${key}.`, false)
    }
    return encodeURIComponent(value)
  })
}

function envString(key: string) {
  const value = (import.meta.env as Record<string, unknown>)[key]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function adaptServiceError(value: unknown, status: number): ServiceError {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
  const nested = raw.error && typeof raw.error === 'object' && !Array.isArray(raw.error)
    ? raw.error as Record<string, unknown>
    : raw
  const code = typeof nested.code === 'string'
    ? nested.code as ServiceError['code']
    : status === 429
      ? 'RATE_LIMITED'
      : 'UNKNOWN_ERROR'
  return serviceError(
    code,
    typeof nested.message === 'string' ? nested.message : `NL2SQL request failed (${status}).`,
    typeof nested.retryable === 'boolean' ? nested.retryable : status >= 500 || status === 429,
  )
}

function notConfigured(operation: keyof HttpEndpointMapping): ServiceError {
  return serviceError(
    'UNKNOWN_ERROR',
    `HTTP mapping for ${operation} is not configured. Set ${ENV_KEYS[operation]}.`,
    false,
  )
}

function serviceError(
  code: ServiceError['code'],
  message: string,
  retryable: boolean,
): ServiceError {
  return { code, message, retryable }
}
