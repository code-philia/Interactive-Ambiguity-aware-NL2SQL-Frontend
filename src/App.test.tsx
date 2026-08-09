import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App, { ClarificationCard, StepContent } from './App'
import { databaseCatalog } from './mocks/catalog'
import {
  PANCREAS_QUERY,
  buildPancreasSnapshot,
  pancreasQuestions,
} from './mocks/pancreas-intention-tree'
import * as mockServiceModule from './services/nl2sql/mock-service'
import {
  MISSING_OPTION_TEXT,
  mapQaProtocolQuestion,
} from './services/nl2sql/qa-protocol-adapter'
import type { Nl2SqlService, TurnResponse } from './services/nl2sql/types'

async function submitPancreasQuery(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/natural language query/i), PANCREAS_QUERY)
  await user.click(screen.getByRole('button', { name: /analyze query/i }))
  await screen.findByRole('heading', {
    name: /which data source should identify “pancreas”/i,
  })
}

async function chooseAndSubmit(
  user: ReturnType<typeof userEvent.setup>,
  optionName: RegExp,
) {
  await user.click(await screen.findByLabelText(optionName))
  await user.click(screen.getByRole('button', { name: /submit answer/i }))
}

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts the fixed pancreas session with a full-row query and progressive tree', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByRole('button', { name: /analyze query/i })).toBeDisabled()
    await submitPancreasQuery(user)

    const originalQuery = screen.getByRole('region', { name: /original query/i })
    const tree = screen.getByRole('region', { name: /intention tree answer progress/i })
    expect(within(originalQuery).getByText(PANCREAS_QUERY)).toBeInTheDocument()
    expect(originalQuery.compareDocumentPosition(tree) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(tree).getByText('1. Get pancreas waiting list')).toBeInTheDocument()
    expect(within(tree).getAllByText('Answering')).toHaveLength(1)
    expect(within(tree).queryByText('8.1. Allocation Policy definition')).not.toBeInTheDocument()
    expect(screen.getByText('Fixed mock')).toBeInTheDocument()
  })

  it('turns an answered escape question into an expandable issue node', async () => {
    const user = userEvent.setup()
    render(<App />)
    await submitPancreasQuery(user)

    await user.click(screen.getByRole('button', { name: MISSING_OPTION_TEXT }))
    await user.click(screen.getByRole('button', { name: /submit answer/i }))
    await screen.findByRole('heading', { name: /which “pending” status/i })

    expect(screen.getByText('Answer issue')).toBeInTheDocument()
    expect(screen.getByText(/which data source should identify “pancreas”/i)).toBeInTheDocument()
    const detailsToggle = screen.getByRole('button', { name: /show details/i })
    expect(detailsToggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(detailsToggle)
    expect(screen.getAllByText(MISSING_OPTION_TEXT).length).toBeGreaterThan(1)
    expect(screen.getByText("transplant_matching.org_spec = 'Pancreas'")).toBeInTheDocument()
  })

  it('completes the 16-question happy path with final SQL and the completed tree together', async () => {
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

    await waitFor(() => expect(screen.getByText(/final sql/i)).toBeInTheDocument())
    expect(screen.getByText(/with pancreasmatches as/i)).toBeInTheDocument()
    expect(screen.getByText('5 rows')).toBeInTheDocument()
    expect(screen.getByText('R700574')).toBeInTheDocument()
    expect(screen.getAllByText('Region_10')).toHaveLength(2)
    const tree = screen.getByRole('region', { name: /intention tree answer progress/i })
    expect(within(tree).getByText('9.2. Rank function and tie semantics')).toBeInTheDocument()
    expect(within(tree).queryByText('Answering')).not.toBeInTheDocument()
    expect(
      within(tree).getByRole('button', { name: /locate current question/i }),
    ).toBeDisabled()
  })

  it('retains the five-word fill-in guard outside the main fixed path', async () => {
    const user = userEvent.setup()
    const question = mapQaProtocolQuestion(
      { question_type: 'fill_in', text: 'Supply a short normalization rule.' },
      'fill-in-regression',
    )
    const onAnswer = vi.fn()
    render(<ClarificationCard question={question} onAnswer={onAnswer} />)

    await user.type(screen.getByLabelText(/your answer/i), 'one two three four five six')
    expect(screen.getByText(/use 5 words or fewer/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /submit answer/i })).toBeDisabled()
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('keeps a selected answer mounted while resolve fails and becomes available again', async () => {
    const user = userEvent.setup()
    const question = mapQaProtocolQuestion(
      {
        question_type: 'choice',
        text: 'Choose a metric.',
        options: ['Gross revenue', 'Net revenue'],
      },
      'metric',
    )
    const onAnswer = vi.fn()
    const { rerender } = render(
      <StepContent status="clarifying" question={question} onAnswer={onAnswer} />,
    )

    const grossRevenue = screen.getByRole('button', { name: 'Gross revenue' })
    await user.click(grossRevenue)
    expect(grossRevenue).toHaveAttribute('aria-pressed', 'true')

    rerender(<StepContent status="resolving" question={question} onAnswer={onAnswer} />)
    expect(grossRevenue).toBeDisabled()

    rerender(
      <StepContent
        status="clarifying"
        question={question}
        errorMessage="Temporary failure"
        errorStage="resolve"
        onAnswer={onAnswer}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Temporary failure')
    expect(grossRevenue).toHaveAttribute('aria-pressed', 'true')
    expect(grossRevenue).toBeEnabled()
  })

  it('ignores an analyze response that arrives after New query', async () => {
    const user = userEvent.setup()
    let finishAnalyze!: (response: TurnResponse) => void
    const analyzeResponse = new Promise<TurnResponse>((resolve) => {
      finishAnalyze = resolve
    })
    const service: Nl2SqlService = {
      listDatabases: async () => databaseCatalog,
      analyze: async () => analyzeResponse,
      resolve: vi.fn(),
      executeReadonly: vi.fn(),
    }
    vi.spyOn(mockServiceModule, 'createMockNl2SqlService').mockReturnValue(service)
    render(<App />)

    await screen.findByRole('option', { name: 'Transplant Allocation' })
    await user.type(screen.getByLabelText(/natural language query/i), PANCREAS_QUERY)
    await user.click(screen.getByRole('button', { name: /analyze query/i }))
    await user.click(screen.getByRole('button', { name: /new query/i }))

    await act(async () => {
      finishAnalyze({
        sessionId: 'late-session',
        status: 'needs_clarification',
        questions: [pancreasQuestions[0]!],
        intentionTree: buildPancreasSnapshot(0),
      })
      await analyzeResponse
    })

    expect(screen.getByLabelText(/natural language query/i)).toHaveValue('')
    expect(screen.queryByRole('region', { name: /original query/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /intention tree answer progress/i })).not.toBeInTheDocument()
  })
})
