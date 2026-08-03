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

  it('stores the current clarification and appends answered history', () => {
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
      },
    })
    const resolving = queryReducer(clarifying, {
      type: 'submit_answer',
      answer: {
        questionId: 'metric',
        source: 'choice',
        selectedOptionIds: ['option-0'],
        selectedIndices: [0],
        value: 'Gross revenue',
      },
    })

    expect(resolving.status).toBe('resolving')
    expect(resolving.history).toHaveLength(1)
    expect(resolving.history[0]?.answer.value).toBe('Gross revenue')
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
