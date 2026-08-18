import {
  PANCREAS_QUERY,
  PANCREAS_RESULT_ROWS,
  pancreasQuestions,
} from './pancreas-intention-tree'
import type {
  ChartSpec,
  ProjectionBundle,
  ResultColumn,
  ResultPage,
  SpeculationDraft,
} from '../services/nl2sql/types'

export const PANCREAS_RESULT_COLUMNS: ResultColumn[] = [
  { key: 'recip_ref_reg', label: 'Patient ID', dataType: 'text' },
  { key: 'allc_region', label: 'Allocation region', dataType: 'text' },
  { key: 'med_urgency', label: 'Urgency status', dataType: 'text' },
  { key: 'hla_mis_count', label: 'HLA mismatch count', dataType: 'integer' },
  { key: 'allocation_rank', label: 'Allocation rank', dataType: 'integer' },
]

const COMMITTED_QUERIES = [
  PANCREAS_QUERY,
  'Show pending matches whose matched organ type is Pancreas, with patient ID, region, urgency status, HLA mismatch number, and rank.',
  'Show matches whose matched organ type is Pancreas and match workflow status is Pending, with patient ID, region, urgency status, HLA mismatch number, and rank.',
  'Show pending Pancreas matches using the recipient registry reference from the match as Patient ID, with region, urgency status, HLA mismatch number, and rank.',
  'Show pending Pancreas matches with Patient ID and allocation region for the match, plus urgency status, HLA mismatch number, and rank.',
  'Show pending Pancreas matches with Patient ID, allocation region, exact medical urgency status, HLA mismatch number, and rank.',
  'Show pending Pancreas matches with Patient ID, allocation region, exact medical urgency status, HLA mismatch count for the match, and rank.',
  'Show pending Pancreas matches with the requested fields, ordered by allocation region and then allocation rank.',
  'Use medical urgency status and HLA mismatch count as the Allocation Policy for pending Pancreas matches.',
  'For pending Pancreas matches, apply medical urgency status before HLA mismatch count in the Allocation Policy.',
  'For pending Pancreas matches, use the confirmed priority groups for clinical.med_urgency before HLA mismatch count.',
  'Show clinical.med_urgency as stored while applying the confirmed Allocation Policy.',
  'Sort the confirmed clinical.med_urgency priority from highest to lowest priority.',
  'Within each urgency tier, place fewer HLA mismatches first.',
  'Do not add another tie-breaker when urgency tier and HLA mismatch count are equal.',
  'Compute rank separately within each allocation region.',
  'Show the same rank for ties and skip subsequent rank numbers after ties.',
]

const SPECULATIVE_HIGHLIGHT_TEXTS = [
  'matched organ type is Pancreas',
  'match workflow status is Pending',
  'recipient registry reference from the match as Patient ID',
  'allocation region for the match',
  'exact medical urgency status',
  'HLA mismatch count for the match',
  'ordered by allocation region and then allocation rank',
  'medical urgency status and HLA mismatch count as the Allocation Policy',
  'medical urgency status before HLA mismatch count',
  'confirmed priority groups for clinical.med_urgency',
  'as stored',
  'highest to lowest priority',
  'fewer HLA mismatches first',
  'Do not add another tie-breaker',
  'separately within each allocation region',
  'same rank for ties and skip subsequent rank numbers after ties',
]

export interface ProjectionFixture {
  projection: ProjectionBundle
  pagesByCursor: Map<string, ResultPage>
}

type ProjectionRow = (typeof PANCREAS_RESULT_ROWS)[number]

interface ChartContext {
  questionId?: string
  draft?: SpeculationDraft
}

export function buildCommittedProjection(
  resultSetId: string,
  committedStep: number,
): ProjectionFixture {
  const queryText = COMMITTED_QUERIES[
    Math.max(0, Math.min(committedStep, COMMITTED_QUERIES.length - 1))
  ]!
  return buildProjection(
    resultSetId,
    queryText,
    PANCREAS_RESULT_ROWS,
    [],
    { questionId: pancreasQuestions[committedStep]?.id },
  )
}

export function buildSpeculativeProjection(
  resultSetId: string,
  committedStep: number,
  questionId: string,
  draft: SpeculationDraft,
): ProjectionFixture | undefined {
  const question = pancreasQuestions.find((item) => item.id === questionId)
  if (!question) return undefined

  const interpretation = buildStaticSpeculativeInterpretation(committedStep)
  const chartContext = { questionId, draft }
  const escapeIds = new Set(
    'escapeOptions' in question ? question.escapeOptions.map((option) => option.id) : [],
  )
  if (
    ('selectedOptionIds' in draft && draft.selectedOptionIds.some((id) => escapeIds.has(id)))
    || ('escapeOptionId' in draft && draft.escapeOptionId)
  ) return undefined

  if (draft.type === 'choice') {
    const allOptions = 'options' in question ? question.options : []
    const labels = draft.selectedOptionIds
      .map((id) => allOptions.find((option) => option.id === id)?.label)
      .filter((label): label is string => Boolean(label))
    if (labels.length === 0) return undefined
    const selectedRows = draft.selectedOptionIds.includes('option-0')
      ? PANCREAS_RESULT_ROWS.filter((row) => row.allc_region === 'Region_10')
      : PANCREAS_RESULT_ROWS
    return buildProjection(
      resultSetId,
      interpretation.queryText,
      selectedRows,
      interpretation.queryTextHighlights,
      chartContext,
    )
  }

  if (draft.type === 'text') {
    if (!draft.value.trim()) return undefined
    return buildProjection(
      resultSetId,
      interpretation.queryText,
      PANCREAS_RESULT_ROWS,
      interpretation.queryTextHighlights,
      chartContext,
    )
  }

  if (draft.type === 'ranking') {
    const labels = draft.orderOptionIds
      .map((id) => ('options' in question
        ? question.options.find((option) => option.id === id)?.label
        : undefined))
      .filter((label): label is string => Boolean(label))
    if (labels.length === 0) return undefined
    const rows = [...PANCREAS_RESULT_ROWS].sort((left, right) => {
      if (draft.orderOptionIds[0] === 'option-1') {
        return right.hla_mis_count - left.hla_mis_count
      }
      return left.allocation_rank - right.allocation_rank
    })
    return buildProjection(
      resultSetId,
      interpretation.queryText,
      rows,
      interpretation.queryTextHighlights,
      chartContext,
    )
  }

  const assignedIds = Object.values(draft.groups).flat()
  if (assignedIds.length === 0) return undefined
  const rows = draft.complete
    ? PANCREAS_RESULT_ROWS
    : PANCREAS_RESULT_ROWS.slice(0, Math.max(1, Math.min(assignedIds.length, PANCREAS_RESULT_ROWS.length)))
  return buildProjection(
    resultSetId,
    interpretation.queryText,
    rows,
    interpretation.queryTextHighlights,
    chartContext,
  )
}

function buildStaticSpeculativeInterpretation(committedStep: number) {
  const step = Math.max(0, Math.min(committedStep, SPECULATIVE_HIGHLIGHT_TEXTS.length - 1))
  const queryText = COMMITTED_QUERIES[step + 1]!
  const highlightedText = SPECULATIVE_HIGHLIGHT_TEXTS[step]!
  const start = queryText.indexOf(highlightedText)
  if (start < 0) throw new Error(`Invalid speculative highlight fixture at step ${step}`)
  return {
    queryText,
    queryTextHighlights: [{ start, end: start + highlightedText.length }],
  }
}

function buildProjection(
  resultSetId: string,
  queryText: string,
  rows: ProjectionRow[],
  queryTextHighlights: ProjectionBundle['queryTextHighlights'] = [],
  chartContext: ChartContext = {},
): ProjectionFixture {
  const firstPageSize = Math.min(3, rows.length)
  const firstRows = rows.slice(0, firstPageSize)
  const pagesByCursor = new Map<string, ResultPage>()
  const firstCursor = rows.length > firstPageSize ? `${resultSetId}-page-2` : undefined
  if (firstCursor) {
    pagesByCursor.set(firstCursor, {
      rows: rows.slice(firstPageSize),
      loadedRowCount: rows.length,
    })
  }

  return {
    projection: {
      queryText,
      queryTextHighlights,
      result: {
        resultSetId,
        columns: PANCREAS_RESULT_COLUMNS,
        firstPage: {
          rows: firstRows,
          loadedRowCount: firstRows.length,
          ...(firstCursor ? { nextCursor: firstCursor } : {}),
        },
        totalRowCount: rows.length,
      },
      chart: buildContextualChart(resultSetId, rows, chartContext),
    },
    pagesByCursor,
  }
}

function buildContextualChart(
  resultSetId: string,
  rows: ProjectionRow[],
  context: ChartContext,
): ChartSpec {
  switch (context.questionId) {
    case 'question-1':
    case 'question-2':
      return buildRegionChart(
        resultSetId,
        rows,
        'A result-based fallback while the filter field is being clarified.',
      )
    case 'question-3':
      return buildPatientValueChart(
        resultSetId,
        rows,
        'hla_mis_count',
        'HLA mismatches by patient',
        'HLA mismatch count',
        'Uses the selected patient identifier to label result records.',
      )
    case 'question-4':
      return buildRegionChart(
        resultSetId,
        rows,
        'Groups the speculative matches by the region field currently being clarified.',
      )
    case 'question-5':
      return buildCountChart(
        resultSetId,
        rows,
        (row) => row.med_urgency,
        'urgency',
        'Matches by urgency status',
        'Urgency status',
        'Shows the values produced by the urgency field currently being clarified.',
      )
    case 'question-6':
      return buildCountChart(
        resultSetId,
        rows,
        (row) => String(row.hla_mis_count),
        'mismatchCount',
        'Matches by HLA mismatch count',
        'HLA mismatch count',
        'Shows the distribution of the mismatch field currently being clarified.',
        (left, right) => Number(left) - Number(right),
      )
    case 'question-7':
      return buildRankChart(resultSetId, rows, 'Current output order by patient')
    case 'question-8-1':
      return buildAverageMismatchByUrgencyChart(resultSetId, rows)
    case 'question-8-2':
      return buildRankChart(resultSetId, rows, 'Current Allocation Policy order by patient')
    case 'question-8-3':
      return context.draft?.type === 'grouping'
        ? buildProposedUrgencyPriorityChart(resultSetId, rows, context.draft)
        : buildUrgencyStatusChart(resultSetId, rows)
    case 'question-8-4':
      return buildUrgencyStatusChart(resultSetId, rows)
    case 'question-8-5':
      return buildRankChart(resultSetId, rows, 'Ranks after urgency ordering')
    case 'question-8-6':
      return buildPatientValueChart(
        resultSetId,
        rows,
        'hla_mis_count',
        'HLA mismatches by patient',
        'HLA mismatch count',
        'Makes the selected HLA sort direction visible across result records.',
      )
    case 'question-8-7':
      return buildRankChart(resultSetId, rows, 'Ranks after the tie-breaking policy')
    case 'question-9-1':
      return buildRankChart(resultSetId, rows, 'Ranks within allocation regions')
    case 'question-9-2':
      return buildRankChart(resultSetId, rows, 'Final rank values within allocation regions')
    default:
      return buildRankChart(resultSetId, rows, 'Final allocation rank by patient and region')
  }
}

function buildRegionChart(
  resultSetId: string,
  rows: ProjectionRow[],
  description: string,
): ChartSpec {
  return buildCountChart(
    resultSetId,
    rows,
    (row) => row.allc_region,
    'region',
    'Matches by allocation region',
    'Allocation region',
    description,
  )
}

function buildUrgencyStatusChart(resultSetId: string, rows: ProjectionRow[]): ChartSpec {
  return buildCountChart(
    resultSetId,
    rows,
    (row) => row.med_urgency,
    'urgency',
    'Matches by displayed urgency status',
    'Urgency status',
    'Shows the as-displayed urgency values in the speculative result.',
  )
}

function buildCountChart(
  resultSetId: string,
  rows: ProjectionRow[],
  categoryFor: (row: ProjectionRow) => string,
  categoryField: string,
  title: string,
  categoryLabel: string,
  description: string,
  sort?: (left: string, right: string) => number,
): ChartSpec {
  const counts = new Map<string, number>()
  rows.forEach((row) => {
    const category = categoryFor(row)
    counts.set(category, (counts.get(category) ?? 0) + 1)
  })
  const entries = [...counts.entries()]
  if (sort) entries.sort(([left], [right]) => sort(left, right))
  return {
    id: `${resultSetId}-${categoryField}`,
    type: 'bar',
    title,
    description,
    x: { field: categoryField, label: categoryLabel },
    y: [{ field: 'matches', label: 'Matches' }],
    values: entries.map(([category, matches]) => ({ [categoryField]: category, matches })),
  }
}

function buildPatientValueChart(
  resultSetId: string,
  rows: ProjectionRow[],
  valueField: 'hla_mis_count' | 'allocation_rank',
  title: string,
  valueLabel: string,
  description: string,
  includeRegion = false,
): ChartSpec {
  return {
    id: `${resultSetId}-${valueField}-by-patient`,
    type: 'bar',
    title,
    description,
    x: { field: 'patient', label: includeRegion ? 'Patient and region' : 'Patient ID' },
    y: [{ field: 'value', label: valueLabel }],
    values: rows.map((row) => ({
      patient: includeRegion
        ? `${row.recip_ref_reg} · ${row.allc_region}`
        : row.recip_ref_reg,
      value: row[valueField],
    })),
  }
}

function buildRankChart(resultSetId: string, rows: ProjectionRow[], title: string): ChartSpec {
  return buildPatientValueChart(
    resultSetId,
    rows,
    'allocation_rank',
    title,
    'Allocation rank',
    'Shows the ranking outcome for each patient while preserving allocation-region context.',
    true,
  )
}

function buildAverageMismatchByUrgencyChart(
  resultSetId: string,
  rows: ProjectionRow[],
): ChartSpec {
  const values = new Map<string, { total: number; count: number }>()
  rows.forEach((row) => {
    const current = values.get(row.med_urgency) ?? { total: 0, count: 0 }
    current.total += row.hla_mis_count
    current.count += 1
    values.set(row.med_urgency, current)
  })
  return {
    id: `${resultSetId}-policy-fields`,
    type: 'bar',
    title: 'Average HLA mismatches by urgency status',
    description: 'Connects the two fields currently considered for the Allocation Policy.',
    x: { field: 'urgency', label: 'Urgency status' },
    y: [{ field: 'averageMismatch', label: 'Average HLA mismatch count' }],
    values: [...values.entries()].map(([urgency, value]) => ({
      urgency,
      averageMismatch: value.total / value.count,
    })),
  }
}

function buildProposedUrgencyPriorityChart(
  resultSetId: string,
  rows: ProjectionRow[],
  draft: Extract<SpeculationDraft, { type: 'grouping' }>,
): ChartSpec {
  const question = pancreasQuestions.find((item) => item.id === 'question-8-3')
  const groupByUrgency = new Map<string, string>()
  if (question?.type === 'grouping') {
    Object.entries(draft.groups).forEach(([group, optionIds]) => {
      optionIds.forEach((optionId) => {
        const label = question.options.find((option) => option.id === optionId)?.label
        if (label) groupByUrgency.set(label, group)
      })
    })
  }
  return buildCountChart(
    resultSetId,
    rows,
    (row) => groupByUrgency.get(row.med_urgency) ?? 'Unassigned',
    'priority',
    'Matches by proposed urgency priority',
    'Proposed urgency priority',
    'Applies the current grouping draft to urgency values in the speculative result.',
  )
}
