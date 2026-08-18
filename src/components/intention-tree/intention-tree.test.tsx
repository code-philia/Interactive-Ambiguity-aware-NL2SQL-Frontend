import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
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
  it('renders the original query and the only interactive current question in active-first semantic order', () => {
    render(
      <IntentionTreePanel
        snapshot={buildPancreasSnapshot(0)}
        history={[]}
        currentQuestion={firstQuestion}
        resolving={false}
        sessionKey="session-1"
        originalQuery="pancreas"
        onAnswer={vi.fn()}
      />,
    )

    const panel = screen.getByRole('region', { name: /intention tree answer progress/i })
    expect(within(panel).getByText('Answer progress')).toBeInTheDocument()
    expect(within(panel).getByText('0 answers committed')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: /undo last answer/i })).toBeDisabled()
    expect(within(panel).queryByText(/revision/i)).not.toBeInTheDocument()
    expect(
      within(panel).queryByRole('heading', { name: 'Intention tree' }),
    ).not.toBeInTheDocument()
    expect(within(panel).getByText('Original query')).toBeInTheDocument()
    expect(within(panel).getByText('pancreas')).toBeInTheDocument()

    const rootNode = within(panel).getByText('Original query').closest('.tree-query-root-node')
    const rootItem = rootNode?.closest('.tree-root-item')
    const rootChildren = rootItem?.querySelector('.tree-root-children')

    expect(rootItem).toBeInTheDocument()
    expect(rootChildren).toBeInTheDocument()
    expect(rootItem).toContainElement(rootChildren as HTMLElement)
    expect(
      Array.from(rootChildren?.children ?? []).every(
        (child) => child.matches('[data-tree-kind="intention"][data-depth="1"]'),
      ),
    ).toBe(true)
    expect(within(rootChildren as HTMLElement).getByText('9. Show their rank'))
      .toBeInTheDocument()

    expect(within(panel).getAllByText('Answering')).toHaveLength(1)
    expect(within(panel).getAllByRole('heading', { name: firstQuestion.prompt })).toHaveLength(1)
    expect(within(panel).getByRole('button', { name: /submit answer/i })).toBeInTheDocument()
    expect(within(panel).getByText(firstQuestion.options[0]!.label)).toBeInTheDocument()
    expect(within(panel).getByText('9. Show their rank')).toBeInTheDocument()

    const questionItems = panel.querySelectorAll('[data-tree-kind="question"]')
    expect(questionItems).toHaveLength(1)
    expect(questionItems[0]).toHaveTextContent(firstQuestion.prompt)
    expect(panel.querySelector('.react-flow')).not.toBeInTheDocument()
    expect(panel.querySelector('[class*="react-flow"][class*="handle"]')).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: /zoom|fit tree|locate/i })).not.toBeInTheDocument()
  })

  it('keeps non-active intentions collapsed and lets the user reveal and hide their answered questions', async () => {
    const user = userEvent.setup()
    const history: ClarificationRecord[] = [
      {
        question: firstQuestion,
        answer: {
          questionId: firstQuestion.id,
          source: 'choice',
          selectedOptionIds: [firstQuestion.options[1]!.id],
          selectedIndices: [firstQuestion.options[1]!.backendIndex],
          value: firstQuestion.options[1]!.label,
        },
      },
    ]

    render(
      <IntentionTreePanel
        snapshot={buildPancreasSnapshot(1)}
        history={history}
        currentQuestion={pancreasQuestions[1]!}
        resolving={false}
        sessionKey="session-1"
        originalQuery="pancreas"
        onAnswer={vi.fn()}
      />,
    )

    const panel = screen.getByRole('region', { name: /intention tree answer progress/i })
    const firstQuestionPrompt = within(panel).queryByText(firstQuestion.prompt)
    expect(firstQuestionPrompt).not.toBeInTheDocument()
    const expand = within(panel).getByRole('button', { name: /expand 1\. get pancreas waiting list/i })
    expect(expand).toHaveAttribute('aria-expanded', 'false')
    expect(expand.closest('[data-tree-kind="intention"]')?.parentElement)
      .toHaveClass('tree-root-children')

    await user.click(expand)
    expect(within(panel).getByText(firstQuestion.prompt)).toBeInTheDocument()
    const details = within(panel).getByRole('button', { name: /show details/i })
    expect(details).toHaveAttribute('aria-expanded', 'false')

    await user.click(details)
    expect(within(panel).getByText('Question type')).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: /collapse 1\. get pancreas waiting list/i }))
    expect(within(panel).queryByText(firstQuestion.prompt)).not.toBeInTheDocument()
  })

  it('preserves valid disclosure state across snapshots and clears it for a new session', async () => {
    const user = userEvent.setup()
    const history: ClarificationRecord[] = [
      {
        question: firstQuestion,
        answer: {
          questionId: firstQuestion.id,
          source: 'choice',
          selectedOptionIds: [firstQuestion.options[1]!.id],
          selectedIndices: [firstQuestion.options[1]!.backendIndex],
          value: firstQuestion.options[1]!.label,
        },
      },
    ]
    const props = {
      history,
      resolving: false,
      originalQuery: 'pancreas',
      onAnswer: vi.fn(),
    }
    const { rerender } = render(
      <IntentionTreePanel
        {...props}
        snapshot={buildPancreasSnapshot(1)}
        currentQuestion={pancreasQuestions[1]!}
        sessionKey="session-1"
      />,
    )

    await user.click(screen.getByRole('button', { name: /expand 1\. get pancreas waiting list/i }))
    expect(screen.getByText(firstQuestion.prompt)).toBeInTheDocument()

    rerender(
      <IntentionTreePanel
        {...props}
        snapshot={buildPancreasSnapshot(2)}
        currentQuestion={pancreasQuestions[2]!}
        sessionKey="session-1"
      />,
    )
    expect(screen.getByText(firstQuestion.prompt)).toBeInTheDocument()

    rerender(
      <IntentionTreePanel
        {...props}
        snapshot={buildPancreasSnapshot(2)}
        currentQuestion={pancreasQuestions[2]!}
        sessionKey="session-2"
      />,
    )
    await waitFor(() => expect(screen.queryByText(firstQuestion.prompt)).not.toBeInTheDocument())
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
        currentQuestion={pancreasQuestions[1]!}
        resolving={false}
        sessionKey="session-1"
        originalQuery="pancreas"
        onAnswer={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: /expand 1\. get pancreas waiting list/i }))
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

  it('renders a completed snapshot without an answering node or canvas controls', () => {
    render(
      <IntentionTreePanel
        snapshot={buildPancreasSnapshot(16)}
        history={[]}
        resolving={false}
        sessionKey="session-1"
        originalQuery="pancreas"
        onAnswer={vi.fn()}
      />,
    )

    expect(screen.queryByText('Answering')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /zoom|fit tree|locate/i })).not.toBeInTheDocument()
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
