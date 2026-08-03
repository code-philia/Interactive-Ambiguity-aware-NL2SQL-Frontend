import { describe, expect, it } from 'vitest'
import {
  BAD_QUESTION_TEXT,
  MISSING_OPTION_TEXT,
  isFillInValueValid,
  mapQaProtocolQuestion,
  serializeQaProtocolAnswer,
} from './qa-protocol-adapter'

describe('mapQaProtocolQuestion', () => {
  it('maps all four QA protocol question types into frontend types', () => {
    expect(
      mapQaProtocolQuestion(
        { question_type: 'choice', text: 'Pick one', multi: false, options: ['A'] },
        'q1',
      ).type,
    ).toBe('single_choice')
    expect(
      mapQaProtocolQuestion(
        { question_type: 'choice', text: 'Pick many', multi: true, options: ['A'] },
        'q2',
      ).type,
    ).toBe('multi_choice')
    expect(mapQaProtocolQuestion({ question_type: 'fill_in', text: 'Fill' }, 'q3').type).toBe('text')
    expect(
      mapQaProtocolQuestion(
        { question_type: 'ranking', text: 'Rank', options: ['A', 'B'] },
        'q4',
      ).type,
    ).toBe('ranking')
    expect(
      mapQaProtocolQuestion(
        { question_type: 'grouping', text: 'Group', options: ['A', 'B'] },
        'q5',
      ).type,
    ).toBe('grouping')
  })

  it('keeps escape option backend indices while relabeling them for users', () => {
    const question = mapQaProtocolQuestion(
      {
        question_type: 'ranking',
        text: 'Rank',
        options: ['A', 'B', MISSING_OPTION_TEXT, BAD_QUESTION_TEXT],
      },
      'ranking',
    )

    expect(question.type).toBe('ranking')
    if (question.type !== 'ranking') return

    expect(question.options.map((option) => option.backendIndex)).toEqual([0, 1])
    expect(question.escapeOptions.map((option) => option.backendIndex)).toEqual([2, 3])
    expect(question.escapeOptions.map((option) => option.label)).toEqual([
      MISSING_OPTION_TEXT,
      BAD_QUESTION_TEXT,
    ])
  })
})

describe('serializeQaProtocolAnswer', () => {
  it('serializes answers without rationale', () => {
    expect(
      serializeQaProtocolAnswer({
        questionId: 'choice',
        source: 'choice',
        selectedOptionIds: ['option-0'],
        selectedIndices: [0],
        value: 'A',
      }),
    ).toEqual({ selected_indices: [0] })

    expect(
      serializeQaProtocolAnswer({
        questionId: 'text',
        source: 'text',
        value: '10',
      }),
    ).toEqual({ value: '10' })

    expect(
      serializeQaProtocolAnswer({
        questionId: 'ranking',
        source: 'ranking',
        orderOptionIds: ['option-1', 'option-0'],
        order: [1, 0],
        value: 'B > A',
      }),
    ).toEqual({ order: [1, 0] })

    expect(
      serializeQaProtocolAnswer({
        questionId: 'grouping',
        source: 'grouping',
        groups: { Finished: ['option-0'] },
        backendGroups: { Finished: [0] },
        value: 'Finished: 1',
      }),
    ).toEqual({ groups: { Finished: [0] } })
  })
})

describe('isFillInValueValid', () => {
  it('requires a non-empty answer with at most five words', () => {
    expect(isFillInValueValid('')).toBe(false)
    expect(isFillInValueValid('one two three four five')).toBe(true)
    expect(isFillInValueValid('one two three four five six')).toBe(false)
  })
})
