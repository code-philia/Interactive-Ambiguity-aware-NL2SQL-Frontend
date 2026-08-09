import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ClarificationRecord } from '../../app/query-reducer'
import { AnsweredQuestionDetails } from './answered-question-details'

const choiceRecord: ClarificationRecord = {
  question: {
    id: 'choice-1',
    type: 'single_choice',
    prompt: 'Choose one',
    options: [
      { id: 'a', label: 'Option A', value: 'a', backendIndex: 0, kind: 'real' },
      { id: 'b', label: 'Option B', value: 'b', backendIndex: 1, kind: 'real' },
    ],
    escapeOptions: [],
    required: true,
  },
  answer: {
    questionId: 'choice-1',
    source: 'choice',
    selectedOptionIds: ['b'],
    selectedIndices: [1],
    value: 'Option B',
  },
}

const textRecord: ClarificationRecord = {
  question: {
    id: 'text-1',
    type: 'text',
    prompt: 'Enter a value',
    required: true,
    maxWords: 5,
  },
  answer: {
    questionId: 'text-1',
    source: 'text',
    value: 'ten years',
  },
}

const rankingRecord: ClarificationRecord = {
  question: {
    id: 'ranking-1',
    type: 'ranking',
    prompt: 'Rank values',
    options: [
      { id: 'a', label: 'Alpha', value: 'a', backendIndex: 0, kind: 'real' },
      { id: 'b', label: 'Beta', value: 'b', backendIndex: 1, kind: 'real' },
    ],
    escapeOptions: [],
    required: true,
  },
  answer: {
    questionId: 'ranking-1',
    source: 'ranking',
    orderOptionIds: ['b', 'a'],
    order: [1, 0],
    value: 'Beta → Alpha',
  },
}

const groupingRecord: ClarificationRecord = {
  question: {
    id: 'grouping-1',
    type: 'grouping',
    prompt: 'Group values',
    options: [
      { id: 'a', label: 'Alpha', value: 'a', backendIndex: 0, kind: 'real' },
      { id: 'b', label: 'Beta', value: 'b', backendIndex: 1, kind: 'real' },
    ],
    escapeOptions: [],
    required: true,
    initialGroups: ['Priority 1', 'Priority 2'],
  },
  answer: {
    questionId: 'grouping-1',
    source: 'grouping',
    groups: { 'Priority 1': ['b'], 'Priority 2': ['a'] },
    backendGroups: { 'Priority 1': [1], 'Priority 2': [0] },
    value: 'Priority 1: Beta | Priority 2: Alpha',
  },
}

describe('AnsweredQuestionDetails', () => {
  it('shows choice options and the selected answer as static cards', () => {
    render(<AnsweredQuestionDetails record={choiceRecord} detailsId="choice-details" />)

    const options = screen.getByRole('region', { name: 'Options' })
    const answer = screen.getByRole('region', { name: 'Your answer' })
    expect(within(options).getByText('Option A')).toBeInTheDocument()
    expect(within(options).getByText('Option B')).toBeInTheDocument()
    expect(within(answer).getByText('Option B')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('shows a text answer in a compact read-only field surface', () => {
    render(<AnsweredQuestionDetails record={textRecord} detailsId="text-details" />)

    expect(screen.getByLabelText('Submitted text answer')).toHaveTextContent('ten years')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('shows ranking answers as numbered fixed rows', () => {
    render(<AnsweredQuestionDetails record={rankingRecord} detailsId="ranking-details" />)

    const ranking = screen.getByRole('list', { name: 'Your ranking' })
    const rows = within(ranking).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('1Beta')
    expect(rows[1]).toHaveTextContent('2Alpha')
  })

  it('shows grouping answers in named group containers', () => {
    render(<AnsweredQuestionDetails record={groupingRecord} detailsId="grouping-details" />)

    expect(screen.getByRole('group', { name: 'Priority 1' })).toHaveTextContent('Beta')
    expect(screen.getByRole('group', { name: 'Priority 2' })).toHaveTextContent('Alpha')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})
