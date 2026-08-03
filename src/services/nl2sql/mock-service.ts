import { databaseCatalog } from '../../mocks/catalog'
import type {
  AnalyzeInput,
  ClarificationAnswer,
  ExecuteInput,
  Nl2SqlService,
  QueryExecution,
  ResolveInput,
  ServiceError,
  TurnResponse,
} from './types'
import {
  BAD_QUESTION_TEXT,
  MISSING_OPTION_TEXT,
  mapQaProtocolQuestion,
} from './qa-protocol-adapter'

interface MockServiceOptions {
  delayMs?: number
}

interface SessionRecord {
  step: number
  answers: ClarificationAnswer[]
}

const sessions = new Map<string, SessionRecord>()

export function createMockNl2SqlService(
  options: MockServiceOptions = {},
): Nl2SqlService {
  const delayMs = options.delayMs ?? 250

  return {
    async listDatabases() {
      await delay(delayMs)
      return databaseCatalog
    },
    async analyze(input: AnalyzeInput) {
      await delay(delayMs)
      const sessionId = `mock-${sessions.size + 1}`
      sessions.set(sessionId, { step: 0, answers: [] })

      if (input.query.toLowerCase().includes('total orders')) {
        return readyResponse(sessionId, 'Show total orders by region')
      }

      return {
        sessionId,
        status: 'needs_clarification',
        questions: [constructorReliabilityQuestions[0]!],
      }
    },
    async resolve(input: ResolveInput) {
      await delay(delayMs)
      const session = sessions.get(input.sessionId)
      if (!session) throw serviceError('SESSION_EXPIRED', 'Session expired.', false)

      session.answers.push(input.answer)
      session.step += 1

      const nextQuestion = constructorReliabilityQuestions[session.step]
      if (nextQuestion) {
        return {
          sessionId: input.sessionId,
          status: 'needs_clarification',
          questions: [nextQuestion],
          rewrittenQuery: 'Show top constructors ranked by reliability rate.',
        }
      }

      return readyResponse(
        input.sessionId,
        'Show the top 20 most reliable constructors with at least 10 non-retired races, including total starts, finishes, and reliability rate.',
      )
    },
    async executeReadonly(input: ExecuteInput) {
      await delay(delayMs)
      if (/^\s*(delete|update|insert|drop|alter|create|truncate)\b/i.test(input.sql)) {
        throw serviceError(
          'READ_ONLY_VIOLATION',
          'The backend rejected this SQL because it is not read-only.',
          false,
        )
      }

      return {
        columns: [
          { key: 'cstr_key', label: 'Constructor ID', dataType: 'integer' },
          { key: 'namelabel', label: 'Constructor', dataType: 'text' },
          { key: 'total_races', label: 'Total races', dataType: 'integer' },
          { key: 'completed_races', label: 'Completed races', dataType: 'integer' },
          { key: 'reliability_rate', label: 'Reliability rate', dataType: 'numeric' },
        ],
        rows: [
          { cstr_key: 6, namelabel: 'Ferrari', total_races: 144, completed_races: 144, reliability_rate: '100.00' },
          { cstr_key: 3, namelabel: 'Williams', total_races: 132, completed_races: 132, reliability_rate: '100.00' },
          { cstr_key: 25, namelabel: 'Tyrrell', total_races: 74, completed_races: 74, reliability_rate: '100.00' },
          { cstr_key: 4, namelabel: 'Renault', total_races: 65, completed_races: 65, reliability_rate: '100.00' },
          { cstr_key: 34, namelabel: 'Brabham', total_races: 63, completed_races: 63, reliability_rate: '100.00' },
        ],
        rowCount: 5,
        truncated: false,
        executionMs: 92,
      } satisfies QueryExecution
    },
  }
}

function readyResponse(
  sessionId: string,
  rewrittenQuery: string,
): TurnResponse {
  return {
    sessionId,
    status: 'ready',
    questions: [],
    rewrittenQuery,
    sql: `WITH eligible_constructors AS (
    SELECT unitnode AS cstr_key
    FROM constructor_results
    WHERE st_mark IS NULL
    GROUP BY unitnode
    HAVING COUNT(*) >= 10
),
constructor_metrics AS (
    SELECT
        c.cstr_key,
        c.namelabel,
        COUNT(*) AS total_races,
        COUNT(*) FILTER (WHERE cr.st_mark IS NULL) AS completed_races,
        (COUNT(*) FILTER (WHERE cr.st_mark IS NULL)::numeric / COUNT(*)) * 100 AS reliability_rate
    FROM constructor_results cr
    JOIN constructors c ON cr.unitnode = c.cstr_key
    WHERE cr.unitnode IN (SELECT cstr_key FROM eligible_constructors)
    GROUP BY c.cstr_key, c.namelabel
)
SELECT cstr_key, namelabel, total_races, completed_races, reliability_rate
FROM constructor_metrics
ORDER BY reliability_rate DESC, total_races DESC
LIMIT 20;`,
  }
}

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function serviceError(
  code: ServiceError['code'],
  message: string,
  retryable: boolean,
): ServiceError {
  return { code, message, retryable }
}

const performanceDetailsQuestion = mapQaProtocolQuestion(
  {
    question_type: 'fill_in',
    text: 'Which supporting race counts should be returned as performance details?',
  },
  'performance-detail-counts',
)

if (performanceDetailsQuestion.type === 'text') {
  performanceDetailsQuestion.placeholder = 'Example: Total and completed race counts'
}

const resultFieldGroupingQuestion = mapQaProtocolQuestion(
  {
    question_type: 'grouping',
    text: 'How should the result fields be organized? Assign each field to "Constructor identity" or "Performance details".',
    options: [
      'Constructor identifier',
      'Constructor name',
      'Total races started',
      'Completed races',
      'Reliability rate percentage',
      MISSING_OPTION_TEXT,
      BAD_QUESTION_TEXT,
    ],
  },
  'result-field-categories',
)

if (resultFieldGroupingQuestion.type === 'grouping') {
  resultFieldGroupingQuestion.initialGroups = [
    'Constructor identity',
    'Performance details',
  ]
}

const constructorReliabilityQuestions = [
  mapQaProtocolQuestion(
    {
      question_type: 'choice',
      text: 'Which meaning of "reliable constructors" should be used?',
      multi: false,
      options: [
        'Finish-rate reliability: completed races divided by started races',
        'Average points scored per race',
        'Fewest races with a special retirement status',
        MISSING_OPTION_TEXT,
        BAD_QUESTION_TEXT,
      ],
    },
    'reliability-definition',
  ),
  performanceDetailsQuestion,
  mapQaProtocolQuestion(
    {
      question_type: 'ranking',
      text: 'Rank the result ordering rules from primary to secondary.',
      options: [
        'Higher reliability rate first',
        'More total races first',
        MISSING_OPTION_TEXT,
        BAD_QUESTION_TEXT,
      ],
    },
    'result-ordering-rules',
  ),
  resultFieldGroupingQuestion,
]
