import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App, { ClarificationCard, StepContent } from './App'
import { PANCREAS_QUERY } from './mocks/pancreas-intention-tree'
import { createMockNl2SqlService } from './services/nl2sql/mock-service'
import * as mockServiceModule from './services/nl2sql/mock-service'
import { mapQaProtocolQuestion } from './services/nl2sql/qa-protocol-adapter'

function useInstantMock() {
  const service = createMockNl2SqlService({ delayMs: 0 })
  vi.spyOn(mockServiceModule, 'createMockNl2SqlService').mockReturnValue(service)
}

async function submitPancreasQuery(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/natural language query/i), PANCREAS_QUERY)
  await user.click(screen.getByRole('button', { name: /analyze query/i }))
  await screen.findByRole('heading', { name: /which data source should identify “pancreas”/i })
}

async function chooseAndSubmit(user: ReturnType<typeof userEvent.setup>, optionName: RegExp) {
  await user.click(await screen.findByLabelText(optionName))
  await user.click(screen.getByRole('button', { name: /submit answer/i }))
}

describe('App phase 5', () => {
  afterEach(() => vi.restoreAllMocks())

  it('starts the motivating example with one integrated question and a committed projection', async () => {
    useInstantMock()
    const user = userEvent.setup()
    render(<App />)
    await submitPancreasQuery(user)

    expect(screen.getByText('Motivating example mock')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: /current interpretation/i })).toHaveTextContent(PANCREAS_QUERY)
    expect(screen.getByRole('region', { name: /current projection/i })).toBeInTheDocument()
    const queryResult = screen.getByRole('region', { name: 'Query result' })
    const relatedChart = screen.getByRole('region', { name: 'Related chart' })
    expect(queryResult.compareDocumentPosition(relatedChart) & Node.DOCUMENT_POSITION_FOLLOWING)
      .not.toBe(0)
    expect(screen.getByRole('heading', { name: /matches by allocation region/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /result rows/i })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: /which data source should identify “pancreas”/i })).toHaveLength(1)
    expect(screen.queryByText('Original query')).not.toBeInTheDocument()
    expect(screen.queryByText(/final sql/i)).not.toBeInTheDocument()
  })

  it('debounces a valid draft into a visibly differentiated preview without committing it', async () => {
    useInstantMock()
    const user = userEvent.setup()
    render(<App />)
    await submitPancreasQuery(user)
    await user.click(screen.getByLabelText(/matched organ type/i))

    const queryRegion = screen.getByRole('region', { name: /current interpretation/i })
    await waitFor(() => expect(queryRegion).toHaveTextContent(
      'Show pending matches whose matched organ type is Pancreas, with patient ID, region, urgency status, HLA mismatch number, and rank.',
    ))
    expect(within(queryRegion).getByText('Preview')).toBeInTheDocument()
    expect(queryRegion.querySelector('[data-diff-state="changed"]')).toHaveTextContent(
      'matched organ type is Pancreas',
    )
    expect(queryRegion).not.toHaveTextContent(/interpret the current ambiguity as/i)
    expect(screen.getByRole('heading', { name: /which data source should identify “pancreas”/i })).toBeInTheDocument()
    expect(screen.getByText('0 answers committed')).toBeInTheDocument()
  })

  it('keeps ranking untouched until the user explicitly accepts or changes the suggested order', async () => {
    const user = userEvent.setup()
    const question = mapQaProtocolQuestion({
      question_type: 'ranking', text: 'Rank fields.', options: ['Urgency', 'Mismatch count'],
    }, 'ranking')
    const onAnswer = vi.fn()
    const onDraftChange = vi.fn()
    render(<ClarificationCard question={question} onAnswer={onAnswer} onDraftChange={onDraftChange} />)

    expect(screen.getByText('Suggested initial order')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /submit answer/i })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /use this order/i }))
    expect(screen.getByRole('button', { name: /submit answer/i })).toBeEnabled()
    expect(onAnswer).not.toHaveBeenCalled()
    expect(onDraftChange).toHaveBeenLastCalledWith(
      question,
      expect.objectContaining({ type: 'ranking', status: 'explicitly_accepted' }),
    )
  })

  it('completes the 16-question mock, shows no SQL, and can Undo from the final result', async () => {
    useInstantMock()
    const user = userEvent.setup()
    render(<App />)
    await submitPancreasQuery(user)

    await chooseAndSubmit(user, /matched organ type/i)
    await chooseAndSubmit(user, /match workflow status/i)
    await chooseAndSubmit(user, /recipient registry reference from the match/i)
    await chooseAndSubmit(user, /allocation region for the match/i)
    await chooseAndSubmit(user, /medical urgency status \(clinical\.med_urgency\)/i)
    await chooseAndSubmit(user, /hla mismatch count for the match/i)
    await chooseAndSubmit(user, /allocation region, then allocation rank/i)
    await user.click(await screen.findByLabelText(/^medical urgency status/i))
    await user.click(screen.getByLabelText(/^hla mismatch count/i))
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    await screen.findByRole('heading', { name: /rank the allocation policy fields/i })
    await user.click(screen.getByRole('button', { name: /use this order/i }))
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    await screen.findByRole('heading', { name: /priority order of the clinical\.med_urgency/i })
    await user.selectOptions(screen.getByLabelText(/group for status 1a/i), 'Priority 1')
    await user.selectOptions(screen.getByLabelText(/group for status 1b/i), 'Priority 2')
    await user.selectOptions(screen.getByLabelText(/^group for status 2$/i), 'Priority 3')
    await user.selectOptions(screen.getByLabelText(/^group for 2$/i), 'Priority 3')
    await user.selectOptions(screen.getByLabelText(/^group for status 3$/i), 'Priority 4')
    await user.selectOptions(screen.getByLabelText(/^group for 3$/i), 'Priority 4')
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    await chooseAndSubmit(user, /as is, without any normalization/i)
    await chooseAndSubmit(user, /^ascending \(status 1a first/i)
    await chooseAndSubmit(user, /^fewer hla mismatches first/i)
    await chooseAndSubmit(user, /^do not break ties$/i)
    await chooseAndSubmit(user, /separately within each allocation region/i)
    await chooseAndSubmit(user, /same rank and skip subsequent rank numbers/i)

    const final = await screen.findByRole('region', { name: /^final result$/i })
    expect(within(final).getByRole('heading', { name: 'Result' })).toBeInTheDocument()
    expect(screen.queryByText(/final sql/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/with pancreasmatches as/i)).not.toBeInTheDocument()
    const answerProgress = screen.getByRole('region', { name: /intention tree answer progress/i })
    await user.click(within(answerProgress).getByRole('button', { name: /undo last answer/i }))
    await screen.findByRole('heading', { name: /how should tied recipients receive rank values/i })
    expect(screen.queryByRole('region', { name: /^final result$/i })).not.toBeInTheDocument()
  }, 20_000)

  it('preserves a selected control draft after a resolve error', async () => {
    const user = userEvent.setup()
    const question = mapQaProtocolQuestion({
      question_type: 'choice', text: 'Choose a metric.', options: ['Gross revenue', 'Net revenue'],
    }, 'metric')
    const onAnswer = vi.fn()
    const { rerender } = render(<StepContent status="clarifying" question={question} onAnswer={onAnswer} />)
    const option = screen.getByRole('button', { name: 'Gross revenue' })
    await user.click(option)
    rerender(<StepContent status="resolving" question={question} onAnswer={onAnswer} />)
    rerender(<StepContent status="clarifying" question={question} errorMessage="Temporary failure" errorStage="resolve" onAnswer={onAnswer} />)
    expect(option).toHaveAttribute('aria-pressed', 'true')
    expect(option).toBeEnabled()
  })
})
