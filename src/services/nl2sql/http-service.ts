import type {
  AnalyzeInput,
  DatabaseOption,
  ExecuteInput,
  Nl2SqlService,
  QueryExecution,
  ResolveInput,
  ServiceError,
  TurnResponse,
} from './types'

interface HttpServiceOptions {
  baseUrl?: string
}

export function createHttpNl2SqlService(
  options: HttpServiceOptions = {},
): Nl2SqlService {
  const baseUrl = options.baseUrl ?? import.meta.env.VITE_API_BASE_URL

  return {
    async listDatabases(): Promise<DatabaseOption[]> {
      throw notConfigured(baseUrl)
    },
    async analyze(_input: AnalyzeInput): Promise<TurnResponse> {
      throw notConfigured(baseUrl)
    },
    async resolve(_input: ResolveInput): Promise<TurnResponse> {
      throw notConfigured(baseUrl)
    },
    async executeReadonly(_input: ExecuteInput): Promise<QueryExecution> {
      throw notConfigured(baseUrl)
    },
  }
}

function notConfigured(baseUrl?: string): ServiceError {
  return {
    code: 'UNKNOWN_ERROR',
    message: baseUrl
      ? 'The QA HTTP API endpoint mapping is not configured yet.'
      : 'Set VITE_API_BASE_URL after the backend QA API is available.',
    retryable: false,
  }
}
