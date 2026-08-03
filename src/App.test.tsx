import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'
import {
  BAD_QUESTION_TEXT,
  MISSING_OPTION_TEXT,
} from './services/nl2sql/qa-protocol-adapter'

const CONSTRUCTOR_QUERY =
  'Show the top 20 most reliable constructors with at least 10 non-retired races'

async function submitConstructorQuery(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/natural language query/i), CONSTRUCTOR_QUERY)
  await user.click(screen.getByRole('button', { name: /analyze query/i }))
  await screen.findByRole('heading', {
    name: /which meaning of "reliable constructors"/i,
  })
}

async function advanceToRanking(user: ReturnType<typeof userEvent.setup>) {
  await submitConstructorQuery(user)
  await user.click(screen.getByLabelText(/finish-rate reliability/i))
  await user.click(screen.getByRole('button', { name: /submit answer/i }))
  await user.type(
    await screen.findByLabelText(/your answer/i),
    'Total and completed race counts',
  )
  await user.click(screen.getByRole('button', { name: /submit answer/i }))
  await screen.findByRole('heading', { name: /rank the result ordering rules/i })
}

describe('App', () => {
  it('disables submit for an empty query and completes the constructor reliability flow', async () => {
    const user = userEvent.setup()
    render(<App />)

    const submit = screen.getByRole('button', { name: /analyze query/i })
    expect(submit).toBeDisabled()

    await submitConstructorQuery(user)
    await user.click(screen.getByLabelText(/finish-rate reliability/i))
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    expect(
      await screen.findByRole('heading', {
        name: /which supporting race counts/i,
      }),
    ).toBeInTheDocument()
    await user.type(
      screen.getByLabelText(/your answer/i),
      'Total and completed race counts',
    )
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    expect(
      await screen.findByRole('heading', {
        name: /rank the result ordering rules/i,
      }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    expect(
      await screen.findByRole('heading', {
        name: /how should the result fields be organized/i,
      }),
    ).toBeInTheDocument()
    await user.selectOptions(
      screen.getByLabelText(/group for constructor identifier/i),
      'Constructor identity',
    )
    await user.selectOptions(
      screen.getByLabelText(/group for constructor name/i),
      'Constructor identity',
    )
    await user.selectOptions(
      screen.getByLabelText(/group for total races started/i),
      'Performance details',
    )
    await user.selectOptions(
      screen.getByLabelText(/group for completed races/i),
      'Performance details',
    )
    await user.selectOptions(
      screen.getByLabelText(/group for reliability rate percentage/i),
      'Performance details',
    )
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    await waitFor(() => {
      expect(screen.getByText(/final sql/i)).toBeInTheDocument()
    })
    expect(screen.getByText(/Ferrari/i)).toBeInTheDocument()
    expect(screen.getByText(/answer progress/i)).toBeInTheDocument()
    expect(screen.queryByText(/^Schema$/i)).not.toBeInTheDocument()
  })

  it('blocks fill-in submission when the answer is longer than five words', async () => {
    const user = userEvent.setup()
    render(<App />)

    await submitConstructorQuery(user)
    await user.click(await screen.findByLabelText(/finish-rate reliability/i))
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    await user.type(await screen.findByLabelText(/your answer/i), 'one two three four five six')

    expect(screen.getByText(/use 5 words or fewer/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /submit answer/i })).toBeDisabled()
  })

  it('focuses the workspace on the current question after analysis', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.queryByText(/start with a question/i)).not.toBeInTheDocument()

    await submitConstructorQuery(user)

    expect(screen.queryByLabelText(/natural language query/i)).not.toBeInTheDocument()
    const originalQuery = screen.getByRole('region', { name: /original query/i })
    expect(within(originalQuery).getByText(CONSTRUCTOR_QUERY)).toBeInTheDocument()
    const typeBadge = screen.getByText('single choice')
    const instructions = screen.getByRole('list', { name: /how to answer/i })
    const prompt = screen.getByRole('heading', {
      name: /which meaning of "reliable constructors"/i,
    })

    expect(
      typeBadge.compareDocumentPosition(instructions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      instructions.compareDocumentPosition(prompt) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(within(instructions).getByText('Select only one answer')).toBeInTheDocument()

    const finishRate = screen.getByLabelText(/finish-rate reliability/i)
    await user.click(finishRate)
    expect(screen.getByRole('button', { name: /submit answer/i })).toBeEnabled()
    await user.click(finishRate)
    expect(screen.getByRole('button', { name: /submit answer/i })).toBeDisabled()
  })

  it('separates escape answers from normal single-choice options', async () => {
    const user = userEvent.setup()
    render(<App />)

    await submitConstructorQuery(user)

    const normalOptions = screen.getByRole('group', { name: /answer options/i })
    const escapeOptions = screen.getByRole('group', { name: /escape options/i })
    expect(
      within(normalOptions).queryByRole('button', { name: MISSING_OPTION_TEXT }),
    ).not.toBeInTheDocument()
    expect(
      within(escapeOptions).getByRole('button', { name: MISSING_OPTION_TEXT }),
    ).toHaveClass('escape-option')
    expect(within(escapeOptions).getByText('Alternative / issue')).toBeInTheDocument()
  })

  it('reorders numbered ranking slots by drag and toggles optional issues', async () => {
    const user = userEvent.setup()
    render(<App />)
    await advanceToRanking(user)

    expect(screen.getByText('Drag the options to rank them by importance')).toBeInTheDocument()
    const ranking = screen.getByRole('list', { name: /ranking options/i })
    expect(within(ranking).getAllByRole('listitem')).toHaveLength(2)
    const firstSlot = within(ranking).getByRole('listitem', {
      name: /ranking position 1: higher reliability rate first/i,
    })
    const secondSlot = within(ranking).getByRole('listitem', {
      name: /ranking position 2: more total races first/i,
    })

    fireEvent.dragStart(within(firstSlot).getByLabelText(/drag higher reliability rate first/i))
    fireEvent.dragOver(secondSlot)
    fireEvent.drop(secondSlot)

    expect(
      within(ranking).getByRole('listitem', {
        name: /ranking position 1: more total races first/i,
      }),
    ).toBeInTheDocument()
    expect(
      within(ranking).getByRole('listitem', {
        name: /ranking position 2: higher reliability rate first/i,
      }),
    ).toBeInTheDocument()

    const missingOption = screen.getByRole('button', { name: MISSING_OPTION_TEXT })
    await user.click(missingOption)
    expect(missingOption).toHaveAttribute('aria-pressed', 'true')
    await user.click(missingOption)
    expect(missingOption).toHaveAttribute('aria-pressed', 'false')
  })

  it('allows an incomplete grouping only when the bad-question issue is selected', async () => {
    const user = userEvent.setup()
    render(<App />)
    await advanceToRanking(user)
    await user.click(screen.getByRole('button', { name: /submit answer/i }))
    await screen.findByRole('heading', { name: /how should the result fields be organized/i })

    expect(
      screen.getByText('Assign every option to exactly one group'),
    ).toBeInTheDocument()
    expect(screen.getByRole('separator')).toBeInTheDocument()

    const submit = screen.getByRole('button', { name: /submit answer/i })
    expect(submit).toBeDisabled()

    await user.click(screen.getByRole('button', { name: MISSING_OPTION_TEXT }))
    expect(submit).toBeDisabled()

    await user.click(screen.getByRole('button', { name: BAD_QUESTION_TEXT }))
    expect(submit).toBeEnabled()
    await user.click(submit)

    expect(await screen.findByText(/final sql/i)).toBeInTheDocument()
  })
})
