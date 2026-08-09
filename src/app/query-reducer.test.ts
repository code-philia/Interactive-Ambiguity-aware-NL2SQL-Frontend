import { describe, expect, it } from 'vitest'
import {
  createInitialQueryState,
  queryReducer,
  serializeAnswer,
} from './query-reducer'
import { mapQaProtocolQuestion } from '../services/nl2sql/qa-protocol-adapter'

const singleChoiceQuestion = mapQaProtocolQuestion(
  {
    question_type: 'choice',
    text: 'Which revenue metric should be used?',
    multi: false,
    options: ['Gross revenue', 'Net revenue'],
  },
  'metric',
)

const rankingQuestion = mapQaProtocolQuestion(
  {
    question_type: 'ranking',
    text: 'Rank output fields.',
    options: ['Name', 'Reliability rate'],
  },
  'ranking',
)

const groupingQuestion = mapQaProtocolQuestion(
  {
    question_type: 'grouping',
    text: 'Group statuses.',
    options: ['NULL', 'Engine failure'],
  },
  'grouping',
)

const snapshot0 = {
  revision: 0,
  nodes: [
    { id: 'intention-metric', kind: 'intention' as const, label: 'Choose metric', order: 1 },
    {
      id: 'tree-question-metric',
      kind: 'question' as const,
      parentId: 'intention-metric',
      questionId: 'metric',
      prompt: singleChoiceQuestion.prompt,
      state: 'answering' as const,
      order: 1,
    },
  ],
  edges: [
    { id: 'edge-metric', source: 'intention-metric', target: 'tree-question-metric', order: 1 },
  ],
}

const snapshot1 = {
  revision: 1,
  nodes: snapshot0.nodes.map((node) =>
    node.kind === 'question' ? { ...node, state: 'answered' as const } : node,
  ),
  edges: snapshot0.edges,
}

const grossRevenueAnswer = {
  questionId: 'metric',
  source: 'choice' as const,
  selectedOptionIds: ['option-0'],
  selectedIndices: [0],
  value: 'Gross revenue',
}

describe('queryReducer', () => {
  it('locks the submitted query while analyze is running', () => {
    const state = queryReducer(
      createInitialQueryState(),
      {
        type: 'submit_query',
        databaseId: 'commerce',
        dialect: 'PostgreSQL',
        query: 'Show revenue by region',
      },
    )

    expect(state.status).toBe('analyzing')
    expect(state.submitted?.query).toBe('Show revenue by region')
    expect(state.submitted?.databaseId).toBe('commerce')
  })

  it('stores analyze tree and defers history until resolve succeeds', () => {
    const analyzing = queryReducer(
      createInitialQueryState(),
      {
        type: 'submit_query',
        databaseId: 'commerce',
        dialect: 'PostgreSQL',
        query: 'Show revenue by region',
      },
    )
    const clarifying = queryReducer(analyzing, {
      type: 'analyze_success',
      response: {
        sessionId: 's1',
        status: 'needs_clarification',
        questions: [singleChoiceQuestion],
        intentionTree: snapshot0,
      },
    })
    const resolving = queryReducer(clarifying, {
      type: 'submit_answer',
      answer: grossRevenueAnswer,
    })

    expect(clarifying.intentionTree).toEqual(snapshot0)
    expect(resolving.status).toBe('resolving')
    expect(resolving.history).toHaveLength(0)
    expect(resolving.pendingSubmission?.answer.value).toBe('Gross revenue')
    expect(resolving.intentionTree).toEqual(snapshot0)

    const resolved = queryReducer(resolving, {
      type: 'resolve_success',
      response: {
        sessionId: 's1',
        status: 'ready',
        questions: [],
        intentionTree: snapshot1,
        sql: 'select 1',
      },
    })

    expect(resolved.history).toEqual([
      { question: singleChoiceQuestion, answer: grossRevenueAnswer },
    ])
    expect(resolved.pendingSubmission).toBeUndefined()
    expect(resolved.intentionTree).toEqual(snapshot1)
  })

  it('keeps the old question, tree, and pending answer when resolve fails', () => {
    const resolving = {
      ...createInitialQueryState(),
      status: 'resolving' as const,
      sessionId: 's1',
      currentQuestion: singleChoiceQuestion,
      intentionTree: snapshot0,
      pendingSubmission: { question: singleChoiceQuestion, answer: grossRevenueAnswer },
    }

    const failed = queryReducer(resolving, {
      type: 'request_failed',
      stage: 'resolve',
      message: 'Temporary failure',
      retryable: true,
    })

    expect(failed.currentQuestion).toEqual(singleChoiceQuestion)
    expect(failed.intentionTree).toEqual(snapshot0)
    expect(failed.pendingSubmission).toEqual(resolving.pendingSubmission)
    expect(failed.history).toHaveLength(0)
    expect(failed.status).toBe('clarifying')
  })

  it('rejects an older turn atomically instead of mixing its question with the current tree', () => {
    const resolving = {
      ...createInitialQueryState(),
      status: 'resolving' as const,
      sessionId: 's1',
      currentQuestion: singleChoiceQuestion,
      intentionTree: snapshot1,
      pendingSubmission: { question: singleChoiceQuestion, answer: grossRevenueAnswer },
    }
    const state = queryReducer(
      resolving,
      {
        type: 'resolve_success',
        response: {
          sessionId: 's1',
          status: 'ready',
          questions: [],
          intentionTree: snapshot0,
          sql: 'select 1',
        },
      },
    )

    expect(state).toMatchObject({
      ...resolving,
      status: 'clarifying',
      error: {
        stage: 'resolve',
        retryable: true,
      },
    })
    expect(state.error?.message).toMatch(/outdated/i)
  })

  it('moves ready responses into executing after SQL is available', () => {
    const state = queryReducer(
      {
        ...createInitialQueryState(),
        status: 'resolving',
        sessionId: 's1',
        currentQuestion: singleChoiceQuestion,
      },
      {
        type: 'resolve_success',
        response: {
          sessionId: 's1',
          status: 'ready',
          questions: [],
          intentionTree: snapshot1,
          rewrittenQuery: 'Show gross revenue by region',
          sql: 'select region, sum(gross_revenue) from orders group by region',
        },
      },
    )

    expect(state.status).toBe('executing')
    expect(state.sql).toContain('gross_revenue')
    expect(state.rewrittenQuery).toBe('Show gross revenue by region')
  })
})

describe('serializeAnswer', () => {
  it('serializes choice answers as protocol indices', () => {
    expect(serializeAnswer(singleChoiceQuestion, { selectedOptionIds: ['option-1'] })).toEqual({
      questionId: 'metric',
      source: 'choice',
      selectedOptionIds: ['option-1'],
      selectedIndices: [1],
      value: 'Net revenue',
    })
  })

  it('serializes ranking and grouping answers without rationale', () => {
    expect(
      serializeAnswer(rankingQuestion, {
        orderOptionIds: ['option-1', 'option-0'],
      }),
    ).toMatchObject({
      source: 'ranking',
      order: [1, 0],
    })

    expect(
      serializeAnswer(groupingQuestion, {
        groups: {
          Finished: ['option-0'],
          Retired: ['option-1'],
        },
      }),
    ).toEqual({
      questionId: 'grouping',
      source: 'grouping',
      groups: {
        Finished: ['option-0'],
        Retired: ['option-1'],
      },
      backendGroups: {
        Finished: [0],
        Retired: [1],
      },
      value: 'Finished: 1, Retired: 1',
    })
  })
})
