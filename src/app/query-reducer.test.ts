import { describe, expect, it } from 'vitest'
import {
  createInitialQueryState,
  queryReducer,
  serializeAnswer,
} from './query-reducer'

const singleChoiceQuestion = {
  id: 'metric',
  type: 'single_choice' as const,
  prompt: 'Which revenue metric should be used?',
  options: [
    {
      id: 'gross',
      label: 'Gross revenue',
      value: 'gross_revenue',
    },
  ],
  allowOther: true,
  required: true,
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
        source: 'option',
        optionId: 'gross',
        value: 'gross_revenue',
      },
    })

    expect(resolving.status).toBe('resolving')
    expect(resolving.history).toHaveLength(1)
    expect(resolving.history[0]?.answer.value).toBe('gross_revenue')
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
  it('serializes selected options and other text without leaking UI state', () => {
    expect(serializeAnswer(singleChoiceQuestion, 'gross', '')).toEqual({
      questionId: 'metric',
      source: 'option',
      optionId: 'gross',
      value: 'gross_revenue',
    })

    expect(serializeAnswer(singleChoiceQuestion, '__other__', 'net revenue')).toEqual({
      questionId: 'metric',
      source: 'other',
      value: 'net revenue',
    })
  })
})
