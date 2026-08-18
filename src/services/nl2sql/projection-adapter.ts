import { normalizeIntentionTree } from './intention-tree-adapter'
import type {
  ChartSpec,
  ClarificationRecord,
  ClarificationQuestion,
  ProjectionBundle,
  ResultColumn,
  ResultPage,
  ResultSetDescriptor,
  SessionTurnResponse,
  SpeculateResponse,
} from './types'

const CHART_TYPES = new Set(['bar', 'line', 'scatter', 'pie'])
const DANGEROUS_CHART_TEXT = /<\s*(?:script|iframe|style|html)|javascript:|on\w+\s*=/i
const MAX_CHART_VALUES = 500

export function adaptProjection(value: unknown): ProjectionBundle {
  const source = object(value, 'projection')
  const queryText = nonEmptyString(source.queryText, 'projection.queryText')
  const queryTextHighlights = adaptTextHighlightRanges(
    source.queryTextHighlights,
    queryText,
  )
  const result = adaptResultSet(source.result)
  const chart = source.chart === null ? null : adaptChart(source.chart)
  const chartUnavailableReason = optionalString(
    source.chartUnavailableReason,
    'projection.chartUnavailableReason',
  )

  if (chart === null && !chartUnavailableReason) {
    throw invalid('projection.chartUnavailableReason is required when chart is null')
  }

  return {
    queryText,
    queryTextHighlights,
    result,
    chart,
    ...(chartUnavailableReason ? { chartUnavailableReason } : {}),
  }
}

export function adaptResultPage(value: unknown, columns?: ResultColumn[]): ResultPage {
  const source = object(value, 'result page')
  if (!Array.isArray(source.rows)) throw invalid('result page rows must be an array')
  const rows = source.rows.map((row, rowIndex) => adaptRow(row, columns, rowIndex))
  const loadedRowCount = finiteNonNegativeInteger(
    source.loadedRowCount,
    'result page loadedRowCount',
  )
  if (loadedRowCount < rows.length) {
    throw invalid('result page loadedRowCount cannot be smaller than its row count')
  }
  const nextCursor = optionalNonEmptyString(source.nextCursor, 'result page nextCursor')
  return {
    rows,
    loadedRowCount,
    ...(nextCursor ? { nextCursor } : {}),
  }
}

export function adaptSpeculateResponse(value: unknown): SpeculateResponse {
  const source = object(value, 'speculate response')
  const projection = adaptProjection(source.projection)
  if (projection.queryTextHighlights.length === 0) {
    throw invalid('speculate response projection must include at least one queryText highlight')
  }
  return {
    sessionId: nonEmptyString(source.sessionId, 'speculate response sessionId'),
    baseRevision: finiteNonNegativeInteger(
      source.baseRevision,
      'speculate response baseRevision',
    ),
    questionId: nonEmptyString(source.questionId, 'speculate response questionId'),
    clientRequestId: nonEmptyString(
      source.clientRequestId,
      'speculate response clientRequestId',
    ),
    speculationId: nonEmptyString(source.speculationId, 'speculate response speculationId'),
    projection,
  }
}

export function adaptSessionTurnResponse(value: unknown): SessionTurnResponse {
  const source = object(value, 'session turn response')
  const sessionId = nonEmptyString(source.sessionId, 'session turn response sessionId')
  const revision = finiteNonNegativeInteger(source.revision, 'session turn response revision')
  const status = source.status
  if (status !== 'needs_clarification' && status !== 'ready') {
    throw invalid('session turn response status is invalid')
  }
  if (!Array.isArray(source.history)) throw invalid('session turn response history must be an array')
  const history = source.history as ClarificationRecord[]
  validateHistory(history)
  const canUndo = source.canUndo
  if (typeof canUndo !== 'boolean' || canUndo !== (history.length > 0)) {
    throw invalid('session turn response canUndo must equal history.length > 0')
  }

  const currentQuestion = status === 'needs_clarification'
    ? object(source.currentQuestion, 'session turn response currentQuestion') as unknown as ClarificationQuestion
    : undefined
  if (status === 'ready' && source.currentQuestion !== undefined) {
    throw invalid('ready response cannot include currentQuestion')
  }
  const currentQuestionId = currentQuestion
    ? nonEmptyString((currentQuestion as { id?: unknown }).id, 'currentQuestion.id')
    : undefined
  const intentionTree = normalizeIntentionTree(
    source.intentionTree,
    status,
    currentQuestionId,
  )
  if (intentionTree.revision !== revision) {
    throw invalid('session revision must equal intention tree revision')
  }
  validateHistoryAgainstTree(history, intentionTree.nodes)

  const committedProjection = adaptProjection(source.committedProjection)
  if (committedProjection.queryTextHighlights.length > 0) {
    throw invalid('committed projection queryTextHighlights must be empty')
  }

  const common = {
    sessionId,
    revision,
    history,
    intentionTree,
    committedProjection,
    canUndo,
  }
  return status === 'needs_clarification'
    ? { ...common, status, currentQuestion: currentQuestion! }
    : { ...common, status }
}

function adaptTextHighlightRanges(value: unknown, queryText: string) {
  if (!Array.isArray(value)) {
    throw invalid('projection.queryTextHighlights must be an array')
  }
  let previousEnd = 0
  return value.map((range, index) => {
    const source = object(range, `projection.queryTextHighlights ${index}`)
    const start = finiteNonNegativeInteger(
      source.start,
      `projection.queryTextHighlights ${index} start`,
    )
    const end = finiteNonNegativeInteger(
      source.end,
      `projection.queryTextHighlights ${index} end`,
    )
    if (start >= end || end > queryText.length) {
      throw invalid(`projection.queryTextHighlights ${index} is outside queryText`)
    }
    if (index > 0 && start < previousEnd) {
      throw invalid('projection.queryTextHighlights must be sorted and non-overlapping')
    }
    previousEnd = end
    return { start, end }
  })
}

function adaptResultSet(value: unknown): ResultSetDescriptor {
  const source = object(value, 'result set')
  if (!Array.isArray(source.columns) || source.columns.length === 0) {
    throw invalid('result set columns must be a non-empty array')
  }
  const columns = source.columns.map((column, index) => adaptColumn(column, index))
  if (new Set(columns.map((column) => column.key)).size !== columns.length) {
    throw invalid('result set column keys must be unique')
  }
  const totalRowCount = source.totalRowCount === undefined
    ? undefined
    : finiteNonNegativeInteger(source.totalRowCount, 'result set totalRowCount')
  const firstPage = adaptResultPage(source.firstPage, columns)
  if (totalRowCount !== undefined && firstPage.loadedRowCount > totalRowCount) {
    throw invalid('loaded row count cannot exceed total row count')
  }
  return {
    resultSetId: nonEmptyString(source.resultSetId, 'result set resultSetId'),
    columns,
    firstPage,
    ...(totalRowCount === undefined ? {} : { totalRowCount }),
  }
}

function adaptColumn(value: unknown, index: number): ResultColumn {
  const source = object(value, `result column ${index}`)
  const dataType = optionalString(source.dataType, `result column ${index} dataType`)
  return {
    key: nonEmptyString(source.key, `result column ${index} key`),
    label: nonEmptyString(source.label, `result column ${index} label`),
    ...(dataType ? { dataType } : {}),
  }
}

function adaptRow(value: unknown, columns: ResultColumn[] | undefined, rowIndex: number) {
  const source = object(value, `result row ${rowIndex}`)
  if (columns) {
    const columnKeys = new Set(columns.map((column) => column.key))
    const rowKeys = Object.keys(source)
    if (
      rowKeys.some((key) => !columnKeys.has(key))
      || columns.some((column) => !(column.key in source))
    ) {
      throw invalid(`result row ${rowIndex} does not match result columns`)
    }
  }
  Object.entries(source).forEach(([key, cell]) => {
    if (!isScalar(cell)) throw invalid(`result row ${rowIndex}.${key} must be a scalar value`)
  })
  return source
}

function adaptChart(value: unknown): ChartSpec {
  const source = object(value, 'chart')
  const type = nonEmptyString(source.type, 'chart type')
  if (!CHART_TYPES.has(type)) throw invalid(`unsupported chart type: ${type}`)
  if (!Array.isArray(source.values) || source.values.length > MAX_CHART_VALUES) {
    throw invalid(`chart values must contain at most ${MAX_CHART_VALUES} rows`)
  }

  const x = adaptField(source.x, 'chart x')
  const category = adaptField(source.category, 'chart category')
  const series = adaptField(source.series, 'chart series')
  const y = source.y === undefined
    ? undefined
    : Array.isArray(source.y)
      ? source.y.map((field, index) => requiredField(field, `chart y ${index}`))
      : (() => { throw invalid('chart y must be an array') })()

  if (type === 'pie' && (!category || !y?.length)) {
    throw invalid('pie chart requires category and y fields')
  }
  if (type !== 'pie' && (!x || !y?.length)) {
    throw invalid(`${type} chart requires x and y fields`)
  }

  const referencedFields = [x, category, series, ...(y ?? [])]
    .filter((field): field is { field: string; label: string } => Boolean(field))
  const values = source.values.map((row, rowIndex) => {
    const safeRow = object(row, `chart value ${rowIndex}`)
    Object.entries(safeRow).forEach(([key, cell]) => {
      if (!isChartScalar(cell)) throw invalid(`chart value ${rowIndex}.${key} is invalid`)
      if (typeof cell === 'string' && DANGEROUS_CHART_TEXT.test(cell)) {
        throw invalid(`chart value ${rowIndex}.${key} contains unsafe markup`)
      }
    })
    referencedFields.forEach((field) => {
      if (!(field.field in safeRow)) {
        throw invalid(`chart field ${field.field} is missing from value ${rowIndex}`)
      }
    })
    ;(y ?? []).forEach((field) => {
      const cell = safeRow[field.field]
      if (cell !== null && typeof cell !== 'number') {
        throw invalid(`chart numeric field ${field.field} must contain numbers or null`)
      }
    })
    return safeRow as Record<string, string | number | null>
  })

  const title = safeChartString(source.title, 'chart title')
  const description = source.description === undefined
    ? undefined
    : safeChartString(source.description, 'chart description')
  return {
    id: safeChartString(source.id, 'chart id'),
    type: type as ChartSpec['type'],
    title,
    ...(description ? { description } : {}),
    ...(x ? { x } : {}),
    ...(y ? { y } : {}),
    ...(category ? { category } : {}),
    ...(series ? { series } : {}),
    values,
  }
}

function adaptField(value: unknown, label: string) {
  return value === undefined ? undefined : requiredField(value, label)
}

function requiredField(value: unknown, label: string) {
  const source = object(value, label)
  return {
    field: safeChartString(source.field, `${label} field`),
    label: safeChartString(source.label, `${label} label`),
  }
}

function validateHistory(history: ClarificationRecord[]) {
  const ids = new Set<string>()
  history.forEach((record, index) => {
    const source = object(record, `history record ${index}`)
    const question = object(source.question, `history record ${index} question`)
    const answer = object(source.answer, `history record ${index} answer`)
    const questionId = nonEmptyString(question.id, `history record ${index} question id`)
    const answerQuestionId = nonEmptyString(
      answer.questionId,
      `history record ${index} answer questionId`,
    )
    if (questionId !== answerQuestionId || ids.has(questionId)) {
      throw invalid('history question ids must be unique and match their answers')
    }
    ids.add(questionId)
  })
}

function validateHistoryAgainstTree(
  history: ClarificationRecord[],
  nodes: SessionTurnResponse['intentionTree']['nodes'],
) {
  const answeredQuestionIds = new Set(
    nodes
      .filter((node): node is Extract<(typeof nodes)[number], { kind: 'question' }> =>
        node.kind === 'question' && node.state === 'answered')
      .map((node) => node.questionId),
  )
  if (
    answeredQuestionIds.size !== history.length
    || history.some((record) => !answeredQuestionIds.has(record.question.id))
  ) {
    throw invalid('history must match the answered question nodes in the tree')
  }
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid(`${label} must be an object`)
  }
  return value as Record<string, unknown>
}

function nonEmptyString(value: unknown, label: string) {
  if (typeof value !== 'string' || value.trim() === '') throw invalid(`${label} must be non-empty`)
  return value
}

function optionalString(value: unknown, label: string) {
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw invalid(`${label} must be a string`)
  return value.trim() ? value : undefined
}

function optionalNonEmptyString(value: unknown, label: string) {
  if (value === undefined) return undefined
  return nonEmptyString(value, label)
}

function finiteNonNegativeInteger(value: unknown, label: string) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw invalid(`${label} must be a non-negative integer`)
  }
  return value
}

function safeChartString(value: unknown, label: string) {
  const text = nonEmptyString(value, label)
  if (DANGEROUS_CHART_TEXT.test(text)) throw invalid(`${label} contains unsafe markup`)
  return text
}

function isScalar(value: unknown): value is string | number | boolean | null {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value)
}

function isChartScalar(value: unknown): value is string | number | null {
  return value === null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
}

function invalid(message: string) {
  return Object.assign(new Error(`INVALID_PROJECTION: ${message}`), {
    code: 'INVALID_PROJECTION' as const,
    retryable: false,
  })
}
