import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import {
  buildPancreasSnapshot,
  pancreasQuestions,
} from '../../mocks/pancreas-intention-tree'
import type { ClarificationRecord } from '../../app/query-reducer'
import { MISSING_OPTION_TEXT } from '../../services/nl2sql/qa-protocol-adapter'
import { answerUsesEscapeOption } from './answer-state'
import { IntentionTreePanel } from './intention-tree-panel'

const firstQuestion = pancreasQuestions[0] as Extract<
  (typeof pancreasQuestions)[number],
  { type: 'single_choice' }
>

describe('IntentionTreePanel', () => {
  it('shows only the currently revealed tree and keeps answering details out of the node', () => {
    render(
      <IntentionTreePanel
        snapshot={buildPancreasSnapshot(0)}
        history={[]}
        currentQuestionId={firstQuestion.id}
        sessionKey="session-1"
        originalQuery="pancreas"
      />,
    )

    const panel = screen.getByRole('region', { name: /intention tree answer progress/i })
    expect(within(panel).getByText('Answer progress')).toBeInTheDocument()
    expect(within(panel).getByText('Revision 0')).toBeInTheDocument()
    expect(
      within(panel).queryByRole('heading', { name: 'Intention tree' }),
    ).not.toBeInTheDocument()
    expect(within(panel).getAllByText('Answering')).toHaveLength(1)
    expect(within(panel).getByText(firstQuestion.prompt)).toBeInTheDocument()
    expect(within(panel).queryByText('8.1. Allocation Policy definition')).not.toBeInTheDocument()
    expect(within(panel).queryByText(firstQuestion.options[0]!.label)).not.toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: /zoom in/i })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: /zoom out/i })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: /fit tree/i })).toBeInTheDocument()
    expect(
      within(panel).getByRole('button', { name: /locate current question/i }),
    ).toBeEnabled()
    expect(panel.querySelectorAll('.react-flow__handle-left').length).toBeGreaterThan(0)
    expect(panel.querySelectorAll('.react-flow__handle-right').length).toBeGreaterThan(0)
    expect(panel.querySelector('.react-flow__handle-top')).not.toBeInTheDocument()
    expect(panel.querySelector('.react-flow__handle-bottom')).not.toBeInTheDocument()
  })

  it('expands an answered escape turn with its options, answer, and source-backed SQL snippet', async () => {
    const user = userEvent.setup()
    if (firstQuestion.type !== 'single_choice') return
    const escape = firstQuestion.escapeOptions[0]!
    const history: ClarificationRecord[] = [
      {
        question: firstQuestion,
        answer: {
          questionId: firstQuestion.id,
          source: 'choice',
          selectedOptionIds: [escape.id],
          selectedIndices: [escape.backendIndex],
          value: escape.label,
        },
      },
    ]

    render(
      <IntentionTreePanel
        snapshot={buildPancreasSnapshot(1)}
        history={history}
        currentQuestionId={pancreasQuestions[1]!.id}
        sessionKey="session-1"
        originalQuery="pancreas"
      />,
    )

    expect(screen.getByText('Answer issue')).toBeInTheDocument()
    const prompt = screen.getByText(firstQuestion.prompt)
    const toggle = screen.getByRole('button', { name: /show details/i })
    expect(prompt.tagName).toBe('STRONG')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(screen.getByRole('button', { name: /hide details/i })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(screen.getByText(firstQuestion.options[0]!.label)).toBeInTheDocument()
    expect(screen.getAllByText(MISSING_OPTION_TEXT).length).toBeGreaterThan(0)
    expect(screen.getByText("transplant_matching.org_spec = 'Pancreas'")).toBeInTheDocument()
  })

  it('disables locate current question for a completed snapshot', () => {
    render(
      <IntentionTreePanel
        snapshot={buildPancreasSnapshot(16)}
        history={[]}
        sessionKey="session-1"
        originalQuery="pancreas"
      />,
    )

    expect(screen.getByRole('button', { name: /locate current question/i })).toBeDisabled()
    expect(screen.queryByText('Answering')).not.toBeInTheDocument()
  })
})

describe('answerUsesEscapeOption', () => {
  it('derives escape state from normalized option kinds rather than copy', () => {
    if (firstQuestion.type !== 'single_choice') return
    const escape = firstQuestion.escapeOptions[0]!
    expect(
      answerUsesEscapeOption(firstQuestion, {
        questionId: firstQuestion.id,
        source: 'choice',
        selectedOptionIds: [escape.id],
        selectedIndices: [escape.backendIndex],
        value: 'copy can change',
      }),
    ).toBe(true)
  })
})
